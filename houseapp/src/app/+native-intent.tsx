export function redirectSystemPath({ path }: { path: string }) {
  return path.startsWith('houseapp-lab://auth/callback') ||
    path.startsWith('/auth/callback')
    ? '/'
    : path;
}
