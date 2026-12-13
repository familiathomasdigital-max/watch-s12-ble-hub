import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.herbert.watchs12',
  appName: 'Watch S12',
  webDir: 'dist',
  ios: {
    contentInset: 'always',
  },
  plugins: {
    BluetoothLe: {
      displayStrings: {
        scanning: 'Procurando Watch S12…',
        cancel: 'Cancelar',
        availableDevices: 'Dispositivos disponíveis',
        noDeviceFound: 'Nenhum relógio encontrado',
      },
    },
  },
};

export default config;
