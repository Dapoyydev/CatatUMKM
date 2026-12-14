import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.catatumkm.app",
  appName: "CatatUMKM",
  webDir: "out",
  android: {
    allowMixedContent: false,
  },
};

export default config;
