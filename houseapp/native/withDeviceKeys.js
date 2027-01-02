const { withMainApplication } = require('expo/config-plugins');
const fs = require('fs'),
  path = require('path');
module.exports = (config) =>
  withMainApplication(config, (c) => {
    const app = c.modResults;
    if (
      c.android.package !== 'pt.fafrancisco.houseapp.lab' ||
      app.language !== 'kt'
    )
      throw Error('LAB Android only');
    if (!app.contents.includes('add(DeviceKeys())'))
      app.contents = app.contents.replace(
        'PackageList(this).packages.apply {',
        '$&\n          add(DeviceKeys())',
      );
    if (!app.contents.includes('add(DeviceKeys())'))
      throw Error('Missing device key bridge');
    fs.copyFileSync(
      path.join(__dirname, 'DeviceKeys.java'),
      path.join(path.dirname(app.path), 'DeviceKeys.java'),
    );
    return c;
  });
