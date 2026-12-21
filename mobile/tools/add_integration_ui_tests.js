// Reuse the local-only QA target. No release app source, signing or device install.
const fs=require('fs'),path=require('path');
require('./add_ui_tests.js');
const mobile=path.resolve(__dirname,'..');
fs.appendFileSync(path.join(mobile,'ios/LynxrUITests/LynxrUITests.swift'),'\n'+fs.readFileSync(path.join(mobile,'native-tests/integration/FunctionalIntegrationTests.swift'),'utf8'));
