// The optional native root supports a matching PR A Debug binary + this branch's Metro bundle.
const fs = require('fs'), path = require('path'), xcode = require('xcode');
const base = path.resolve(__dirname, '..');
const native = process.argv[2] ? path.resolve(process.argv[2]) : path.join(base, 'ios');
const file = path.join(native, 'Lynxr.xcodeproj/project.pbxproj');
const project = xcode.project(file);project.parseSync();
const target = Object.entries(project.pbxNativeTargetSection()).find(([key, t]) => t && typeof t === 'object' && String(t.name).replaceAll('"','') === 'LynxrUITests');
if (!target) throw new Error('Create the PR A UI test target first; no app source is modified.');
fs.copyFileSync(path.join(base,'native-tests/formats/FormatUITests.swift'),path.join(native,'LynxrUITests/FormatUITests.swift'));
if (!project.hasFile('LynxrUITests/FormatUITests.swift')) project.addSourceFile('LynxrUITests/FormatUITests.swift',{target:target[0]});
fs.writeFileSync(file,project.writeSync());
