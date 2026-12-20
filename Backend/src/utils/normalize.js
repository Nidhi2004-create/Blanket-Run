const normalizeName = (s) =>
  String(s ?? "")
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();

const canActOnPickup = (pickup, volunteerName, teamName) => {
  const vKey = normalizeName(volunteerName);
  const claimedKey = pickup.claimedByKey ?? normalizeName(pickup.claimedBy);
  if (vKey && vKey === claimedKey) return true;

  const tKey = normalizeName(teamName);
  const pickupTeamKey = pickup.teamKey ?? normalizeName(pickup.teamName);
  return Boolean(tKey && pickupTeamKey && tKey === pickupTeamKey);
};

module.exports = { normalizeName, canActOnPickup };
