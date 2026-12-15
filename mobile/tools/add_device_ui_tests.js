// Physical-only acceptance target in generated iOS output; no app source/media changes.
const fs = require('fs'), path = require('path'), xcode = require('xcode');
const base = path.resolve(__dirname, '..');
const file = path.join(base, 'ios/Lynxr.xcodeproj/project.pbxproj');
const p = xcode.project(file); p.parseSync();
const name = 'DeviceAcceptanceTests';
const existing = Object.values(p.pbxNativeTargetSection()).some(t => t && typeof t === 'object' && String(t.name).replaceAll('"', '') === name);
const folder = path.join(base, 'ios', name); fs.mkdirSync(folder, {recursive:true});
fs.copyFileSync(path.join(base, 'native-tests/physical/DeviceStudioTests.swift'), path.join(folder, 'DeviceStudioTests.swift'));
fs.appendFileSync(path.join(folder, 'DeviceStudioTests.swift'), '\n' + fs.readFileSync(path.join(base, 'native-tests/physical/CreatorJourneyTests.swift'), 'utf8'));
fs.appendFileSync(path.join(folder, 'DeviceStudioTests.swift'), '\n' + fs.readFileSync(path.join(base, 'native-tests/physical/PolishJourneyTests.swift'), 'utf8'));
if (!existing) {
  const t = p.addTarget(name, 'unit_test_bundle', name, 'io.lynxr.mobile.dev.mission012.acceptance');
  t.pbxNativeTarget.productType = '"com.apple.product-type.bundle.ui-testing"';
  p.addBuildPhase([`${name}/DeviceStudioTests.swift`], 'PBXSourcesBuildPhase', 'Sources', t.uuid);
  p.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', t.uuid);
  p.addBuildPhase([], 'PBXResourcesBuildPhase', 'Resources', t.uuid);
  const configs = p.pbxXCBuildConfigurationSection();
  const list = p.pbxXCConfigurationList()[t.pbxNativeTarget.buildConfigurationList];
  for (const ref of list.buildConfigurations) {
    Object.assign(configs[ref.value].buildSettings, {
      SWIFT_VERSION:'5.9', IPHONEOS_DEPLOYMENT_TARGET:'16.4', TARGETED_DEVICE_FAMILY:'1',
      GENERATE_INFOPLIST_FILE:'YES', TEST_TARGET_NAME:'Lynxr', PRODUCT_NAME:name,
      PRODUCT_BUNDLE_IDENTIFIER:'io.lynxr.mobile.dev.mission012.acceptance', CODE_SIGN_STYLE:'Automatic',
      FRAMEWORK_SEARCH_PATHS:'"$(inherited) $(PLATFORM_DIR)/Developer/Library/Frameworks"',
      SWIFT_EMIT_LOC_STRINGS:'NO'
    });
    delete configs[ref.value].buildSettings.INFOPLIST_FILE;
  }
  fs.writeFileSync(file, p.writeSync());
  const app = p.getFirstTarget();
  const ref = (id, product, blueprint) => `<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="${id}" BuildableName="${product}" BlueprintName="${blueprint}" ReferencedContainer="container:Lynxr.xcodeproj"/>`;
  const a = ref(app.uuid, 'Lynxr.app', 'Lynxr'), test = ref(t.uuid, `${name}.xctest`, name);
  fs.writeFileSync(path.join(base, 'ios/Lynxr.xcodeproj/xcshareddata/xcschemes/DeviceAcceptance.xcscheme'),
    `<?xml version="1.0"?><Scheme version="1.3"><BuildAction buildImplicitDependencies="YES"><BuildActionEntries><BuildActionEntry buildForTesting="YES" buildForRunning="YES" buildForProfiling="NO" buildForArchiving="NO" buildForAnalyzing="YES">${a}</BuildActionEntry><BuildActionEntry buildForTesting="YES" buildForRunning="NO" buildForProfiling="NO" buildForArchiving="NO" buildForAnalyzing="NO">${test}</BuildActionEntry></BuildActionEntries></BuildAction><TestAction buildConfiguration="Release" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.IDEFoundation.Launcher.LLDB"><Testables><TestableReference skipped="NO">${test}</TestableReference></Testables></TestAction></Scheme>`);
}
