// Adds an isolated native logic-test target to generated output. Never ships test media.
const xcode = require('xcode'),
  fs = require('fs'),
  path = require('path');
const base = path.resolve(__dirname, '..');
const projectName = process.env.LYNXR_STUDIO_TEST_PROJECT || 'Lynxr';
if (!/^[A-Za-z][A-Za-z0-9]+$/.test(projectName)) throw Error('Invalid generated test project name.');
const file = path.join(base, `ios/${projectName}.xcodeproj/project.pbxproj`);
const p = xcode.project(file);
p.parseSync();
const name = 'StudioNativeTests';
const dir = path.join(base, 'ios', name);
fs.mkdirSync(dir, { recursive: true });
fs.copyFileSync(
  path.join(base, 'native-tests/studio/StudioNativeTests.swift'),
  path.join(dir, 'StudioNativeTests.swift'),
);
for (const color of ['red', 'green', 'blue', 'pause'])
  fs.copyFileSync(
    path.join(base, `.build/studio-fixtures/${color}.mp4`),
    path.join(dir, `${color}.mp4`),
  );
const targetEntry = Object.entries(p.pbxNativeTargetSection()).find(
  ([, t]) => t && typeof t === 'object' && String(t.name).replaceAll('"', '') === name,
);
const target = targetEntry ? {...targetEntry[1], uuid:targetEntry[0]} : undefined;
let testTarget = target;
if (!testTarget) {
  testTarget = p.addTarget(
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
      '../modules/lynxr-studio/ios/StudioCaptionWords.swift',
      '../modules/lynxr-studio/ios/StudioAnalysis.swift',
      '../modules/lynxr-studio/ios/StudioAudioRender.swift',
      '../modules/lynxr-studio/ios/StudioHandoff.swift',
      '../modules/lynxr-studio/ios/VoiceCalibration.swift',
      '../modules/lynxr-studio/ios/CreatorAvatar.swift',
    ],
    'PBXSourcesBuildPhase',
    'Sources',
    testTarget.uuid,
  );
  p.addBuildPhase(
    ['red', 'green', 'blue', 'pause'].map((c) => `${name}/${c}.mp4`),
    'PBXResourcesBuildPhase',
    'Resources',
    testTarget.uuid,
  );
  p.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', testTarget.uuid);
  const configs = p.pbxXCBuildConfigurationSection(),
    list = p.pbxXCConfigurationList()[(testTarget.pbxNativeTarget??testTarget).buildConfigurationList];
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
  const ref = `<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="${testTarget.uuid}" BuildableName="${name}.xctest" BlueprintName="${name}" ReferencedContainer="container:${projectName}.xcodeproj"/>`;
  fs.mkdirSync(path.join(base, `ios/${projectName}.xcodeproj/xcshareddata/xcschemes`), {recursive:true});
  fs.writeFileSync(
    path.join(
      base,
      `ios/${projectName}.xcodeproj/xcshareddata/xcschemes/StudioNativeTests.xcscheme`,
    ),
    `<?xml version="1.0"?><Scheme version="1.3"><BuildAction buildImplicitDependencies="YES"><BuildActionEntries><BuildActionEntry buildForTesting="YES" buildForRunning="NO" buildForProfiling="NO" buildForArchiving="NO" buildForAnalyzing="YES">${ref}</BuildActionEntry></BuildActionEntries></BuildAction><TestAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.IDEFoundation.Launcher.LLDB"><Testables><TestableReference skipped="NO">${ref}</TestableReference></Testables></TestAction></Scheme>`,
  );
}
// Existing generated targets must receive newly added native test dependencies too.
for (const source of ['StudioCaptionWords.swift','VoiceCalibration.swift','CreatorAvatar.swift','StudioAnalysis.swift','StudioAudioRender.swift']) {
  const relative=`../modules/lynxr-studio/ios/${source}`;
  if(!p.hasFile(relative))p.addSourceFile(relative,{target:testTarget.uuid});
}
if(!p.hasFile(`${name}/pause.mp4`))p.addResourceFile(`${name}/pause.mp4`,{target:testTarget.uuid});
if(process.env.LYNXR_STUDIO_TEST_HOST==='1'){
  const app=Object.entries(p.pbxNativeTargetSection()).find(([,t])=>t&&typeof t==='object'&&String(t.name).replaceAll('"','')===projectName);
  if(!app)throw Error('Host app target missing.');
  p.hash.project.objects.PBXTargetDependency??={};
  p.hash.project.objects.PBXContainerItemProxy??={};
  p.addTargetDependency(testTarget.uuid,[app[0]]);
  const schemePath=path.join(base,`ios/${projectName}.xcodeproj/xcshareddata/xcschemes/StudioNativeTests.xcscheme`);
  const reference=`<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="${app[0]}" BuildableName="${projectName}.app" BlueprintName="${projectName}" ReferencedContainer="container:${projectName}.xcodeproj"/>`;
  let scheme=fs.readFileSync(schemePath,'utf8');
  if(!scheme.includes(`BlueprintIdentifier="${app[0]}"`))scheme=scheme.replace('<BuildActionEntries>',`<BuildActionEntries><BuildActionEntry buildForTesting="YES" buildForRunning="NO" buildForProfiling="NO" buildForArchiving="NO" buildForAnalyzing="NO">${reference}</BuildActionEntry>`);
  fs.writeFileSync(schemePath,scheme);
  const configs=p.pbxXCBuildConfigurationSection(),list=p.pbxXCConfigurationList()[(testTarget.pbxNativeTarget??testTarget).buildConfigurationList];
  for(const ref of list.buildConfigurations)Object.assign(configs[ref.value].buildSettings,{TEST_HOST:`"$(BUILT_PRODUCTS_DIR)/${projectName}.app/${projectName}"`,BUNDLE_LOADER:'"$(TEST_HOST)"',TEST_TARGET_NAME:projectName,CODE_SIGN_STYLE:'Automatic',DEVELOPMENT_TEAM:'G2JZAB7Q74'});
}
const realMedia = process.env.LYNXR_REAL_MEDIA_FIXTURE;
if (realMedia) {
  const targetFile = path.join(dir, 'real-media-input.mp4');
  fs.copyFileSync(realMedia, targetFile);
  p.addResourceFile(`${name}/real-media-input.mp4`, { target: testTarget.uuid });
  const nativeTarget = p.pbxNativeTargetSection()[testTarget.uuid];
  const list = p.pbxXCConfigurationList()[nativeTarget.buildConfigurationList];
  const configs = p.pbxXCBuildConfigurationSection();
  for (const ref of list.buildConfigurations)
    configs[ref.value].buildSettings.SWIFT_ACTIVE_COMPILATION_CONDITIONS = '"$(inherited) LYNXR_REQUIRE_REAL_MEDIA"';
}
fs.writeFileSync(file, p.writeSync());
