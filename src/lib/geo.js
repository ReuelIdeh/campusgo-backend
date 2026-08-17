// Haversine formula — computes great-circle distance between two GPS
// coordinates in kilometers. Used specifically (and only) for ranking
// driver/vehicle proximity when an admin schedules a trip — CampusGo's
// fare is flat regardless of distance (see system_settings.flat_fare),
// so this is NOT used anywhere in fare calculation.
function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth's mean radius, km
  const toRad = (deg) => (deg * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

module.exports = { haversineKm };
