import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.simmerly.recipes',
  appName: 'Simmerly',
  webDir: 'out',
  server: {
    androidScheme: 'https',
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
  },
  plugins: {
    StatusBar: {
      style: 'DEFAULT',
      backgroundColor: '#FAF8F5',
    },
  },
};

export default config;
