export interface OptimizeScopeField {
  section: string;
  key: string;
  label?: string;
}

const PROTECTED_KEYS = new Set([
  "company",
  "business",
  "department",
  "org",
  "orgPosition",
  "reportingLine",
  "teamSize",
  "teamComposition",
  "workTime",
  "salary",
  "salaryRange",
  "benefits",
  "workLocation",
  "screening",
  "screeningHard",
  "screeningSoft",
  "screeningExperience",
  "screeningBonus",
  "jdText",
  "jdRequirements",
  "screeningStandards",
  "hardSkills",
  "softSkills",
  "experience",
  "certifications",
  "additionalRequirements",
  "infoSource",
  "updateSuggestion",
  "disclaimer",
  "sourceNote",
  "prohibitedActions",
  "accountSecurity",
  "openQuestions",
]);

const PROTECTED_LABEL_PATTERN =
  /JD|筛选|薪资|薪酬|结算|排班|汇报|团队规模|团队组成|团队人数|公司名称|所属部门|工作地点|禁止行为|账号安全|信息来源|更新建议|免责声明|证书要求|硬性技能|软性素质|经验要求|加分项/;

export function canOptimizeField(field: OptimizeScopeField): boolean {
  if (
    field.section === "s4" ||
    field.section === "s5" ||
    field.section === "s6"
  ) {
    return false;
  }
  if (PROTECTED_KEYS.has(field.key)) return false;
  if (field.label && PROTECTED_LABEL_PATTERN.test(field.label)) return false;
  return true;
}
