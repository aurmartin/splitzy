const SCANS_PER_DAY = 3;

// In memory: restarting the server resets the counts, which only allows a few extra scans.
const scansByUser = new Map<string, number>();
let countedDay = "";

export const takeScan = (userId: string) => {
  const today = new Date().toISOString().slice(0, 10);

  if (today !== countedDay) {
    scansByUser.clear();
    countedDay = today;
  }

  const scans = scansByUser.get(userId) ?? 0;

  if (scans >= SCANS_PER_DAY) {
    return false;
  }

  scansByUser.set(userId, scans + 1);
  return true;
};
