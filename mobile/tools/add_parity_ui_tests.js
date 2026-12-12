// Reuse the existing Personal Team runner identity; only read-only tests are selected.
const fs=require('fs'),path=require('path');
require('./add_device_ui_tests');
fs.copyFileSync(path.resolve(__dirname,'../native-tests/parity/CloudParitySmokeTests.swift'),
  path.resolve(__dirname,'../ios/DeviceAcceptanceTests/DeviceStudioTests.swift'));
