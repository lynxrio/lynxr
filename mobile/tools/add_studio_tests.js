// Adds an isolated native logic-test target to generated output. Never ships test media.
const xcode = require('xcode'),
  fs = require('fs'),
  path = require('path');
const base = path.resolve(__dirname, '..'),
  file = path.join(base, 'ios/Lynxr.xcodeproj/project.pbxproj');
const p = xcode.project(file);
p.parseSync();
const name = 'StudioNativeTests';
const dir = path.join(base, 'ios', name);
fs.mkdirSync(dir, { recursive: true });
fs.copyFileSync(
  path.join(base, 'native-tests/studio/StudioNativeTests.swift'),
  path.join(dir, 'StudioNativeTests.swift'),
);
for (const color of ['red', 'green', 'blue'])
  fs.copyFileSync(
    path.join(base, `.build/studio-fixtures/${color}.mp4`),
    path.join(dir, `${color}.mp4`),
  );
if (
  !Object.values(p.pbxNativeTargetSection()).some(
    (t) =>
      t && typeof t === 'object' && String(t.name).replaceAll('"', '') === name,
  )
) {
  const t = p.addTarget(
    name,
    'unit_test_bundle',
    name,
    'io.lynxr.studio.native-tests',
  );
  p.addBuildPhase(
    [
      `${name}/StudioNativeTests.swift`,
      '../modules/lynxr-studio/ios/StudioStore.swift',
      '../modules/lynxr-studio/ios/StudioMedia.swift',
      '../modules/lynxr-studio/ios/StudioHandoff.swift',
    ],
    'PBXSourcesBuildPhase',
    'Sources',
    t.uuid,
  );
  p.addBuildPhase(
    ['red', 'green', 'blue'].map((c) => `${name}/${c}.mp4`),
    'PBXResourcesBuildPhase',
    'Resources',
    t.uuid,
  );
  p.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', t.uuid);
  const configs = p.pbxXCBuildConfigurationSection(),
    list = p.pbxXCConfigurationList()[t.pbxNativeTarget.buildConfigurationList];
  for (const ref of list.buildConfigurations) {
    const b = configs[ref.value].buildSettings;
    Object.assign(b, {
      SWIFT_VERSION: '5.9',
      IPHONEOS_DEPLOYMENT_TARGET: '16.4',
      TARGETED_DEVICE_FAMILY: '1',
      GENERATE_INFOPLIST_FILE: 'YES',
      PRODUCT_NAME: name,
      TEST_HOST: '""',
      BUNDLE_LOADER: '""',
    });
    delete b.INFOPLIST_FILE;
  }
  fs.writeFileSync(file, p.writeSync());
  const ref = `<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="${t.uuid}" BuildableName="${name}.xctest" BlueprintName="${name}" ReferencedContainer="container:Lynxr.xcodeproj"/>`;
  fs.writeFileSync(
    path.join(
      base,
      'ios/Lynxr.xcodeproj/xcshareddata/xcschemes/StudioNativeTests.xcscheme',
    ),
    `<?xml version="1.0"?><Scheme version="1.3"><BuildAction buildImplicitDependencies="YES"><BuildActionEntries><BuildActionEntry buildForTesting="YES" buildForRunning="NO" buildForProfiling="NO" buildForArchiving="NO" buildForAnalyzing="YES">${ref}</BuildActionEntry></BuildActionEntries></BuildAction><TestAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.IDEFoundation.Launcher.LLDB"><Testables><TestableReference skipped="NO">${ref}</TestableReference></Testables></TestAction></Scheme>`,
  );
}
