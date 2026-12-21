// Generated Xcode QA target only. Does not change app sources or install a phone app.
const fs = require('fs');
const path = require('path');
require('./add_ui_tests.js');
const mobile = path.resolve(__dirname, '..');
fs.appendFileSync(path.join(mobile, 'ios/LynxrUITests/LynxrUITests.swift'),
  '\n' + fs.readFileSync(path.join(mobile, 'native-tests/design/DesignPreviewTests.swift'), 'utf8'));
const schemes = path.join(mobile, 'ios/Lynxr.xcodeproj/xcshareddata/xcschemes');
const scheme = fs.readFileSync(path.join(schemes, 'LynxrLocalTests.xcscheme'), 'utf8')
  .replace('buildConfiguration="Debug"', 'buildConfiguration="Release"')
  .replace('</TestableReference>', '<SelectedTests><Test Identifier="DesignPreviewUITests"/></SelectedTests></TestableReference>');
fs.writeFileSync(path.join(schemes, 'DesignPreviewTests.xcscheme'), scheme);
