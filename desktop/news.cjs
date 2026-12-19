const compare = (a, b) => {
  const left = a.split(".").map(Number),
    right = b.split(".").map(Number);
  for (let i = 0; i < 3; i++)
    if (left[i] !== right[i]) return left[i] - right[i];
  return 0;
};
function selectNews({ version, items }, installed, language, seen) {
  const notices = items
    .filter(
      (item) =>
        (!item.minAppVersion || compare(installed, item.minAppVersion) >= 0) &&
        (!item.maxAppVersion || compare(installed, item.maxAppVersion) <= 0),
    )
    .map((item) => ({
      id: item.id,
      popup: item.popup && !seen.includes(item.id),
      ...(item.content[language] || item.content.zh),
    }));
  return {
    installed,
    latest: version && compare(version, installed) > 0 ? version : null,
    notices,
  };
}
module.exports = { selectNews };
