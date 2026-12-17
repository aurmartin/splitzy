#!/usr/bin/env node
// Puts a TCP proxy in front of the local Supabase stack, with one port per
// simulator, so that each simulator's network can be cut on its own.
//
//   node scripts/network-proxy.mjs start [name=port ...]   (default: A=54401 B=54402)
//   node scripts/network-proxy.mjs offline <name> [reset|drop]
//   node scripts/network-proxy.mjs online <name>
//   node scripts/network-proxy.mjs status
//
// Point each simulator at its port through its own Metro, e.g.
// `SUPABASE_URL=http://127.0.0.1:54402 npm start -- --port 8082`.
//
// Offline modes: `reset` refuses connections, so requests fail right away;
// `drop` accepts them and never answers, so requests hang until they time out.
// Back online, the hanging connections are reset.
import net from "node:net";
import http from "node:http";

const UPSTREAM = { host: "127.0.0.1", port: 54321 };
const CONTROL_PORT = 54400;
const DEFAULT_LINKS = ["A=54401", "B=54402"];
const MODES = ["reset", "drop"];

const parseLinks = (specs) =>
  specs.map((spec) => {
    const [name, port] = spec.split("=");
    if (!name || !Number.isInteger(Number(port))) {
      console.error(`Invalid link "${spec}": expected name=port.`);
      process.exit(1);
    }
    return { name, port: Number(port), state: "online", connections: new Set() };
  });

const cut = (connection, mode) => {
  connection.upstream?.destroy();
  connection.upstream = undefined;

  if (mode === "reset") {
    connection.client.resetAndDestroy();
  } else {
    connection.client.pause();
  }
};

const forward = (link, client) => {
  const connection = { client, upstream: net.connect(UPSTREAM) };
  link.connections.add(connection);

  client.pipe(connection.upstream);
  connection.upstream.pipe(client);

  connection.upstream.on("error", () => client.resetAndDestroy());
  connection.upstream.on("close", () => {
    if (connection.upstream) {
      client.end();
    }
  });
  client.on("error", () => connection.upstream?.destroy());
  client.on("close", () => {
    connection.upstream?.destroy();
    link.connections.delete(connection);
  });
};

const listen = (link) =>
  net
    .createServer((client) => {
      if (link.state === "online") {
        forward(link, client);
        return;
      }

      const connection = { client };
      link.connections.add(connection);
      client.on("error", () => {});
      client.on("close", () => link.connections.delete(connection));
      cut(connection, link.state);
    })
    .listen(link.port, "127.0.0.1");

const setState = (link, state) => {
  if (state === link.state) {
    return;
  }

  for (const connection of link.connections) {
    if (state === "online") {
      connection.client.resetAndDestroy();
    } else {
      cut(connection, state);
    }
  }
  link.state = state;
  console.log(`${link.name} (${link.port}): ${state === "online" ? "online" : `offline (${state})`}`);
};

const describe = (links) =>
  links.map(({ name, port, state, connections }) => ({ name, port, state, connections: connections.size }));

const start = (specs) => {
  const links = parseLinks(specs.length > 0 ? specs : DEFAULT_LINKS);
  links.forEach(listen);

  http
    .createServer((request, response) => {
      const url = new URL(request.url, `http://127.0.0.1:${CONTROL_PORT}`);
      const [, action, name] = url.pathname.split("/");
      const reply = (status, body) => {
        response.writeHead(status, { "Content-Type": "application/json" });
        response.end(JSON.stringify(body));
      };

      if (action === "status") {
        return reply(200, describe(links));
      }

      const link = links.find((candidate) => candidate.name === name);
      if (!link) {
        return reply(404, { error: `Unknown link "${name}"` });
      }

      if (action === "online") {
        setState(link, "online");
      } else if (action === "offline" && MODES.includes(url.searchParams.get("mode") ?? "reset")) {
        setState(link, url.searchParams.get("mode") ?? "reset");
      } else {
        return reply(400, { error: `Unknown action "${action}"` });
      }
      reply(200, describe([link])[0]);
    })
    .listen(CONTROL_PORT, "127.0.0.1");

  console.log(`Proxying to ${UPSTREAM.host}:${UPSTREAM.port}, controlled on ${CONTROL_PORT}:`);
  for (const { name, port } of links) {
    console.log(`  ${name}: http://127.0.0.1:${port}`);
  }
};

const send = async (path) => {
  let response;

  try {
    response = await fetch(`http://127.0.0.1:${CONTROL_PORT}${path}`);
  } catch {
    console.error("The proxy is not running. Start it with: node scripts/network-proxy.mjs start");
    process.exit(1);
  }

  const body = await response.json();
  if (!response.ok) {
    console.error(body.error);
    process.exit(1);
  }
  console.log(JSON.stringify(body, null, 2));
};

const [command, ...args] = process.argv.slice(2);

switch (command) {
  case "start":
    start(args);
    break;
  case "offline":
    await send(`/offline/${args[0]}?mode=${args[1] ?? "reset"}`);
    break;
  case "online":
    await send(`/online/${args[0]}`);
    break;
  case "status":
    await send("/status");
    break;
  default:
    console.error(
      "Usage: node scripts/network-proxy.mjs start [name=port ...] | offline <name> [reset|drop] | online <name> | status",
    );
    process.exit(1);
}
