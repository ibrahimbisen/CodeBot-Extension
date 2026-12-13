import { isDynamicRecord, isString } from "./runtime-values";

export const PROJECT_TEMPLATE_FOLDER_MAX_LENGTH = 4096;

export const PROJECT_FILE_MAP_PATH = ".claude/docs/file-map.md";

export interface ProjectScaffoldSetting {
  templateCopy: boolean;
  templateFolder: string;
  fileMap: boolean;
}

export const DEFAULT_PROJECT_SCAFFOLD: ProjectScaffoldSetting = {
  templateCopy: true,
  templateFolder: "",
  fileMap: true,
};

export function decodeProjectScaffoldSetting(value: unknown): ProjectScaffoldSetting {
  if (
    !isDynamicRecord(value) ||
    typeof value.templateCopy !== "boolean" ||
    !isString(value.templateFolder) ||
    value.templateFolder.length > PROJECT_TEMPLATE_FOLDER_MAX_LENGTH ||
    typeof value.fileMap !== "boolean"
  )
    throw new Error("Invalid project scaffold setting.");
  return { templateCopy: value.templateCopy, templateFolder: value.templateFolder.trim(), fileMap: value.fileMap };
}
