const CAMPAIGN_PREFIX_LENGTH = 5;

function trenchCampaign(trenchName) {
  return String(trenchName ?? "").slice(0, CAMPAIGN_PREFIX_LENGTH);
}

function sortCampaignsNewestFirst(campaigns) {
  return [...campaigns].sort().reverse();
}

// The webapp adds a Trench property to each item to know where it comes from;
// the iDig server would store it as a field of the item.
function removeTrenchFromItems(items) {
  return items.map((item) => {
    const itemWithoutTrench = { ...item };
    delete itemWithoutTrench.Trench;
    return itemWithoutTrench;
  });
}

function itemsOfTrenches(trenchesData) {
  return Object.values(trenchesData).flat().filter(Boolean);
}

export {
  trenchCampaign,
  sortCampaignsNewestFirst,
  removeTrenchFromItems,
  itemsOfTrenches,
};
