require('./add_ui_tests');
const fs = require('fs'),
  path = require('path'),
  xcode = require('xcode');
const base = path.resolve(__dirname, '..'),
  file = path.join(base, 'ios/Lynxr.xcodeproj/project.pbxproj');
fs.copyFileSync(
  path.join(base, 'native-tests/studio/StudioUITests.swift'),
  path.join(base, 'ios/LynxrUITests/StudioUITests.swift'),
);
const p = xcode.project(file);
p.parseSync();
const target = Object.entries(p.pbxNativeTargetSection()).find(
  ([k, t]) =>
    t &&
    typeof t === 'object' &&
    String(t.name).replaceAll('"', '') === 'LynxrUITests',
);
if (!p.hasFile('LynxrUITests/StudioUITests.swift'))
  p.addSourceFile('LynxrUITests/StudioUITests.swift', { target: target[0] });
fs.writeFileSync(file, p.writeSync());
