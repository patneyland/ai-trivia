import fs from "fs";
import path from "path";

const PROMPTS_DIR = path.resolve(__dirname, "../../../prompts");

function loadPrompt(filename: string): string {
  return fs.readFileSync(path.join(PROMPTS_DIR, filename), "utf-8");
}

export const PROMPTS = {
  questionWriting: loadPrompt("question-writing.txt"),
  factCheck: loadPrompt("fact-check.txt"),
};
