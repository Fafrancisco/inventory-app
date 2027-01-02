const lab = 'a7df1392-07ad-4e3f-a712-7070cd78f495';
module.exports = ({ config }) => {
  const u = config.updates;
  if (
    config.android?.package !== 'pt.fafrancisco.houseapp.lab' ||
    config.scheme !== 'houseapp-lab' ||
    config.owner !== 'fafrancisco' ||
    config.slug !== 'houseapp-isolated-lab' ||
    config.runtimeVersion !== 'house-lab-014' ||
    config.extra?.eas?.projectId !== lab ||
    u?.enabled !== true ||
    u.url !== 'https://u.expo.dev/' + lab ||
    u.checkAutomatically !== 'ON_LOAD' ||
    u.requestHeaders?.['expo-channel-name'] !== 'lab' ||
    Object.keys(process.env).some((k) =>
      /^EXPO_PUBLIC_.*(SUPABASE|API_URL|PRODUCTION)/.test(k),
    )
  )
    throw Error('LAB isolation check failed');
  return config;
};
