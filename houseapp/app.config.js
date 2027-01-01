// Re-check on every Expo start/export, after dotenv resolution.
module.exports = ({ config }) => {
  if (
    config.android?.package !== 'pt.fafrancisco.houseapp.lab' ||
    config.scheme !== 'houseapp-lab' ||
    config.updates?.enabled !== false ||
    config.updates?.url ||
    config.extra?.eas?.projectId ||
    Object.keys(process.env).some(k => /^EXPO_PUBLIC_.*(SUPABASE|API_URL|PRODUCTION)/.test(k))
  ) throw Error('LAB isolation check failed');
  return config;
};
