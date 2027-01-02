const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

// "@site/*" is the website's lib/ folder: pricing, pay, tags, listing states and the API contract, so the app and the
// site can't disagree. Only import modules there that are marked client- or browser-safe. Their packages (zod) resolve
// from the app's own node_modules.
const config = getDefaultConfig(__dirname);
const siteLib = path.resolve(__dirname, "../../lib");
config.watchFolders = [siteLib];
config.resolver.resolveRequest = (context, name, platform) => {
  if (name.startsWith("@site/")) return context.resolveRequest(context, path.join(siteLib, name.slice(6)), platform);
  const fromSite = context.originModulePath.startsWith(siteLib + path.sep) && !name.startsWith(".");
  return context.resolveRequest(fromSite ? { ...context, originModulePath: path.join(__dirname, "package.json") } : context, name, platform);
};
module.exports = config;
