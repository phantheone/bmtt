import fs from "fs";
import path from "path";
import { SHOP_CONFIG } from "./config";

export interface LocalAssetStatus {
  hasLogo: boolean;
  availableWorks: string[];
}

export function getLocalAssetStatus(): LocalAssetStatus {
  const publicDir = path.join(process.cwd(), "public");
  const logoFullPath = path.join(publicDir, SHOP_CONFIG.logoPath.replace(/^\//, ""));
  const hasLogo = fs.existsSync(logoFullPath);

  const availableWorks = SHOP_CONFIG.portfolio
    .filter((item) => fs.existsSync(path.join(publicDir, item.src.replace(/^\//, ""))))
    .map((item) => item.src);

  return { hasLogo, availableWorks };
}
