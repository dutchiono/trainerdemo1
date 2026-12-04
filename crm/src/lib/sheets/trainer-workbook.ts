export const trainerWorkbook = {
  id: "1DTPBG47-BaMy5z_N-5PEm2-bCgIlSRy_b0Wy9Y4vlhY",
  title: "Copy of DWC Template_v1",
  url: "https://docs.google.com/spreadsheets/d/1DTPBG47-BaMy5z_N-5PEm2-bCgIlSRy_b0Wy9Y4vlhY/edit",
  manifestVersion: "2026-12-04.2",
  sheets: [
    { id: 1113246448, title: "OVERVIEW", range: "A1:X35", kind: "Phase and definitions" },
    { id: 461415603, title: "TRAINING PROGRAM - PH1 WK1", range: "B2:L49", kind: "Workout prescription" },
    { id: 1122865329, title: "ATHLETE DASHBOARD", range: "B2:J24", kind: "Daily tracking" },
    { id: 1318202663, title: "MEAL PLAN", range: "B2:R30", kind: "Meal plan" },
    { id: 767842367, title: "SUPPLEMENT SCHEDULE", range: "B1:K52", kind: "Supplement schedule" },
    { id: 1747009236, title: "NUTRITION SCHEDULE & STATS", range: "B1:V24", kind: "Nutrition schedule" },
    { id: 1549394885, title: "Input Calculator & Macro Output", range: "A1:U34", kind: "Nutrition calculator" },
    { id: 1854124222, title: "APPENDIX / FAQ", range: "B2:D13", kind: "Education" },
    { id: 1318659601, title: "MEAL PLAN OVERVIEW", range: "B1:P21", kind: "Nutrition summary" },
    { id: 288708342, title: "Exercise Listing", range: "A1:L1000", kind: "Exercise library", requiredColumnCount: 12 },
    { id: 0, title: "Food & Supplement Listing", range: "B1:O154", kind: "Food and supplement library" },
  ],
} as const;

export const trainerWorkbookSource = {
  id: "1TwigHlKSAy1aMZYSmT0zibl9YTuzjlVOwcHuuOXk-Uc",
  title: "DWC Template_v1",
  url: "https://docs.google.com/spreadsheets/d/1TwigHlKSAy1aMZYSmT0zibl9YTuzjlVOwcHuuOXk-Uc/edit",
  manifestVersion: "dynamic",
  folderId: "13_9E9mLzPvG7uTs3J32HpbgPPLQklAYA",
} as const;

export type WorkbookIssue = {
  severity: "INFO" | "WARNING" | "ERROR";
  code: string;
  sheetId?: number;
  sheetName?: string;
  message: string;
  details?: Record<string, unknown>;
};
