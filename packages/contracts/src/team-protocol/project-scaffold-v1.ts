import { PROJECT_TEMPLATE_FOLDER_MAX_LENGTH } from "../ipc-project-scaffold";
import { adminRoute, boolean, empty, fields, type OptionalRouteCodec, string } from "./admin-wire";

export const PROJECT_SCAFFOLD_CAPABILITY = "project-scaffold-v1";

export const PROJECT_SCAFFOLD_ROUTES = {
  settings: "/v1/admin/host/project-scaffold",
  update: "/v1/admin/host/project-scaffold/update",
} as const;

const setting = fields({
  templateCopy: boolean,
  templateFolder: string(PROJECT_TEMPLATE_FOLDER_MAX_LENGTH),
  fileMap: boolean,
});

export const PROJECT_SCAFFOLD_CODECS: ReadonlyMap<string, OptionalRouteCodec> = new Map([
  [PROJECT_SCAFFOLD_ROUTES.settings, adminRoute(empty, setting)],
  [PROJECT_SCAFFOLD_ROUTES.update, adminRoute(setting, setting)],
]);
