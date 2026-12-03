// Injecte une configuration de signature release dans android/app/build.gradle (après `expo prebuild`).
// Variables : ANDROID_KEYSTORE_PATH, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, '..', 'android', 'app', 'build.gradle');
let s = fs.readFileSync(file, 'utf8');
if (s.includes('FRONTO_RELEASE_SIGNING')) process.exit(0);
const block = `
        release { // FRONTO_RELEASE_SIGNING
            storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }`;
s = s.replace(/signingConfigs\s*\{/, (m) => m + block);
// Dans buildTypes.release, remplace signingConfigs.debug par signingConfigs.release
s = s.replace(/(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/, '$1signingConfig signingConfigs.release');
fs.writeFileSync(file, s);
console.log('Release signing configured');
