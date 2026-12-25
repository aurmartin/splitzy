type InvitationPageParams = {
  language: "en" | "fr";
  openUrl: string;
  iosInstallUrl?: string;
  androidInstallUrl?: string;
};

const translations = {
  en: {
    title: "Join a group on Splitzy",
    description:
      "Splitzy helps groups share their expenses. Open this invitation on your phone, with the app installed.",
    open: "Open in Splitzy",
    installTitle: "Don't have the app yet?",
    installDescription: "Install it, then come back to this page to open the invitation.",
    installIos: "Install on iPhone",
    installAndroid: "Install on Android",
  },
  fr: {
    title: "Rejoindre un groupe sur Splitzy",
    description:
      "Splitzy aide les groupes à partager leurs dépenses. Ouvrez cette invitation sur votre téléphone, avec l'app installée.",
    open: "Ouvrir dans Splitzy",
    installTitle: "Vous n'avez pas encore l'app ?",
    installDescription: "Installez-la, puis revenez sur cette page pour ouvrir l'invitation.",
    installIos: "Installer sur iPhone",
    installAndroid: "Installer sur Android",
  },
};

const styles = `
  :root { color-scheme: light dark; --background: #f2f2f7; --surface: #fff; --label: #000; --accent: #0e727a; }
  @media (prefers-color-scheme: dark) {
    :root { --background: #000; --surface: #1c1c1e; --label: #fff; --accent: #1b9aa3; }
  }
  body {
    margin: 0; min-height: 100vh; min-height: 100dvh; display: grid; place-items: center;
    background: var(--background); color: var(--label); font: 17px/1.45 system-ui, sans-serif;
  }
  main { box-sizing: border-box; width: 100%; max-width: 420px; padding: 24px; }
  h1 { margin: 0 0 12px; font-size: 28px; line-height: 1.2; }
  h2 { margin: 0 0 4px; font-size: 17px; }
  p { margin: 0 0 20px; }
  section { margin-top: 32px; padding: 20px; border-radius: 16px; background: var(--surface); }
  a {
    display: block; padding: 14px; border: 2px solid var(--accent); border-radius: 12px;
    color: var(--accent); font-weight: 600; text-align: center; text-decoration: none;
  }
  a + a { margin-top: 12px; }
  a.primary { background: var(--accent); color: #fff; }
`;

export const invitationPage = ({ language, openUrl, iosInstallUrl, androidInstallUrl }: InvitationPageParams) => {
  const t = translations[language];
  const installLinks = [
    iosInstallUrl && `<a href="${iosInstallUrl}">${t.installIos}</a>`,
    androidInstallUrl && `<a href="${androidInstallUrl}">${t.installAndroid}</a>`,
  ].filter(Boolean);
  const installSection =
    installLinks.length > 0
      ? `<section>
        <h2>${t.installTitle}</h2>
        <p>${t.installDescription}</p>
        ${installLinks.join("")}
      </section>`
      : "";

  return `<!doctype html>
<html lang="${language}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <title>${t.title}</title>
    <style>${styles}</style>
  </head>
  <body>
    <main>
      <h1>${t.title}</h1>
      <p>${t.description}</p>
      <a class="primary" href="${openUrl}">${t.open}</a>
      ${installSection}
    </main>
  </body>
</html>
`;
};
