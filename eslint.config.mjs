// Top-level names declared by video-source.js (classic script, loaded before
// app.js and play.js — one shared global lexical scope). Tests use them inside
// page.evaluate callbacks.
const videoSourceGlobals = {
  months: "readonly",
  lessonTypes: "readonly",
  weekdays: "readonly",
  LEVELS: "readonly",
  levelInfo: "readonly",
  levelLabel: "readonly",
  levelFromLegacy: "readonly",
  levelFromAny: "readonly",
  levelThemeClass: "readonly",
  TOOLBAR_BUTTONS: "readonly",
  toolbarButtons: "readonly",
  weekdaySlotKeys: "readonly",
  allSlotKeys: "readonly",
  qrLevelCode: "readonly",
  levelFromQrCode: "readonly",
  monthNumber: "readonly",
  monthFromNumber: "readonly",
  slotToQr: "readonly",
  slotFromQr: "readonly",
  slotTitle: "readonly",
  qrPath: "readonly",
  BOOK_LAYOUT: "readonly",
  bookLayout: "readonly",
  bookEntry: "readonly",
  bookSlotKeys: "readonly",
  bookToolbarButtons: "readonly",
  bookQrPath: "readonly",
  bookQrName: "readonly",
  bookTitle: "readonly",
  COVER_EXT: "readonly",
  coverAssetPath: "readonly",
  YT_ID_RE: "readonly",
  GAME_HOSTS: "readonly",
  isGameUrl: "readonly",
  setExtraGameHosts: "readonly",
  parseVideoSource: "readonly",
  isExternalVideoPage: "readonly",
  publisherVimeoId: "readonly",
  disableYouTubeCaptions: "readonly",
  BUNNY_ORIGIN: "readonly",
  BUNNY_ALLOW: "readonly",
  bunnyVideo: "readonly",
  bunnyFrameSrc: "readonly",
  bunnyPlayer: "readonly",
};

// Top-level names declared by board-view.js (shared DOM builders, loaded
// after video-source.js and before app.js / play.js).
const boardViewGlobals = {
  ICON_SVGS: "readonly",
  buildToolbarButton: "readonly",
  buildCoverCard: "readonly",
  buildWeekRow: "readonly",
};

export default [
  // video-source.js is the shared data/parser file; its declarations are
  // consumed by other scripts (listed in its /* exported */ comment).
  {
    files: ["video-source.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: {
        URL: "readonly",
        // only inside bunnyPlayer (D95) — nothing at the top level
        window: "readonly",
      },
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-undef": "error",
    },
  },
  // board-view.js builds the board markup for both pages; it reads the
  // video-source.js data (weekdays, lessonTypes) and touches the DOM only
  // inside its functions.
  {
    files: ["board-view.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: {
        document: "readonly",
        ...videoSourceGlobals,
      },
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-undef": "error",
    },
  },
  // play.js is the QR student page (play.html) — a classic script loaded after
  // video-source.js and supabase-config.js. Browser-only; reads, never writes.
  {
    files: ["play.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: {
        document: "readonly",
        window: "readonly",
        URLSearchParams: "readonly",
        ...videoSourceGlobals,
        ...boardViewGlobals,
      },
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-undef": "error",
    },
  },
  // background-editor.js and hero-banner.js are classic scripts loaded after
  // app.js, sharing its top-level lexical scope — those cross-file identifiers
  // are globals here.
  {
    files: ["background-editor.js", "hero-banner.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: {
        document: "readonly",
        window: "readonly",
        console: "readonly",
        sb: "readonly",
        state: "readonly",
        isAdmin: "readonly",
        adminState: "readonly",
        levelLabel: "readonly",
        showScreen: "readonly",
        setHash: "readonly",
        updateContentMonthNumber: "readonly",
        applyLevelTheme: "readonly",
        monthLevelTag: "readonly",
        hydrateBackgrounds: "readonly",
        LEVELS: "readonly",
      },
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-undef": "error",
    },
  },
  // hero-scene.js: the home hero story scene (D102), a classic script after
  // hero-banner.js. It only reads the DOM the other scripts write, so it needs
  // no cross-file globals.
  {
    files: ["hero-scene.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: {
        document: "readonly",
        window: "readonly",
      },
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-undef": "error",
    },
  },
  // teacher-resources.js: classic script after app.js (same shared scope).
  {
    files: ["teacher-resources.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: {
        document: "readonly",
        window: "readonly",
        sb: "readonly",
        state: "readonly",
        isAdmin: "readonly",
        showScreen: "readonly",
        setHash: "readonly",
        applyLevelTheme: "readonly",
        monthLevelTag: "readonly",
        canSeeTeacherResources: "readonly",
        LEVELS: "readonly",
        levelLabel: "readonly",
        levelFromAny: "readonly",
      },
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-undef": "error",
    },
  },
  // resource-board.js: classic script after teacher-resources.js (same
  // shared scope) — the teachers' 자료실 screen (2026-11-03).
  {
    files: ["resource-board.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: {
        document: "readonly",
        window: "readonly",
        sb: "readonly",
        isAdmin: "readonly",
        siteFlags: "readonly",
        canSeeBoard: "readonly",
        showScreen: "readonly",
        updateAdminUI: "readonly",
        followDownload: "readonly",
        driveDownloadUrl: "readonly",
        formatFileSize: "readonly",
        RES_FUNCTION: "readonly",
        levelFromAny: "readonly",
        showMonthsFor: "readonly",
        openTeacherResources: "readonly",
      },
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-undef": "error",
    },
  },
  // resource-board-admin.js: classic script after resource-board.js — the
  // admin 자료실 view and the two on/off switches (2026-11-03). Uses
  // lms-admin.js's table helpers at run time.
  {
    files: ["resource-board-admin.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: {
        document: "readonly",
        window: "readonly",
        sb: "readonly",
        isAdmin: "readonly",
        siteFlags: "readonly",
        updateAdminUI: "readonly",
        refreshSignupUI: "readonly",
        adminViewOpeners: "readonly",
        adminTitle: "readonly",
        SUPABASE_BASE: "readonly",
        resourceExt: "readonly",
        driveIdFromLink: "readonly",
        DRIVE_ID_RE: "readonly",
        setTeacherResStatus: "readonly",
        rbSvg: "readonly",
        rbFileKind: "readonly",
        rbLinkInfo: "readonly",
        rbFormatSize: "readonly",
        rbFollowHash: "readonly",
        makeCell: "readonly",
        makeButton: "readonly",
        makeDeleteButton: "readonly",
        primaryCell: "readonly",
        fillSelect: "readonly",
        rbApplyFonts: "readonly",
        boardFontOf: "readonly",
      },
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-undef": "error",
    },
  },
  // lms-admin.js: classic script after app.js (same shared scope) — the
  // member / class / branch views of the admin screen (Phase 3.3).
  {
    files: ["lms-admin.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: {
        document: "readonly",
        window: "readonly",
        sb: "readonly",
        state: "readonly",
        adminRole: "readonly",
        adminViewOpeners: "readonly",
        adminWindowClosers: "readonly",
        adminOrgBegin: "readonly", // D92: the teacher's classes on the top bar
        adminOrgEnd: "readonly",
      },
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-undef": "error",
    },
  },
  // lms-bulk.js: classic script after lms-admin.js (same shared scope) — the
  // 일괄 등록 view (3.4); uses lms-admin.js helpers and the lazily loaded
  // SheetJS (window.XLSX, vendor/).
  {
    files: ["lms-bulk.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: {
        document: "readonly",
        window: "readonly",
        sb: "readonly",
        adminRole: "readonly",
        adminViewOpeners: "readonly",
        lmsAdmin: "readonly",
        loadLmsData: "readonly",
        lmsRpc: "readonly",
        makeTable: "readonly",
        makeCell: "readonly",
        primaryCell: "readonly",
        setText: "readonly",
        fillSelect: "readonly",
        className: "readonly",
        ROLE_LABELS: "readonly",
        LMS_MSG: "readonly",
      },
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-undef": "error",
    },
  },
  // student-activity-admin.js: classic script after lms-bulk.js (same shared
  // scope) — the admin '학생 활동' view (D91); reads the level / month
  // helpers of video-source.js and the admin routing of app.js.
  {
    files: ["student-activity-admin.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: {
        document: "readonly",
        window: "readonly",
        Intl: "readonly",
        sb: "readonly",
        adminRole: "readonly",
        adminViewsAllowed: "readonly",
        adminViewOpeners: "readonly",
        adminAddress: "readonly",
        adminRouteOf: "readonly",
        adminCurrentView: "readonly",
        setAdminView: "readonly",
        levelInfo: "readonly",
        monthNumber: "readonly",
      },
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-undef": "error",
    },
  },
  {
    files: ["app.js", "scripts/**/*.mjs", "tests/**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: {
        document: "readonly",
        window: "readonly",
        history: "readonly",
        console: "readonly",
        process: "readonly",
        URL: "readonly",
        ...videoSourceGlobals,
        ...boardViewGlobals,
      },
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-undef": "error",
    },
  },
];
