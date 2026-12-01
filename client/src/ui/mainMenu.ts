import { type ArmyChoice, armyIds, enemyArmyIds } from "../app/armies";
import { type MessageKey, t } from "../i18n";
import {
  exportProfile,
  importProfile,
  loadProfile,
  MAX_NAME_LENGTH,
  saveProfile,
  totals,
} from "../profile";
import { factionLabel } from "../rules";
import {
  CAMPAIGNS,
  type Campaign,
  type CampaignDifficulty,
  type CampaignFaction,
  type CampaignMission,
  type CampaignProgress,
  findCampaignMission,
  readCampaignDifficulty,
  writeCampaignDifficulty,
} from "./campaign";
import { appendDiv } from "./dom";
import type { VolumeSliderChannel } from "./gameMenu";
import { goalText, TUTORIALS, type TutorialMission } from "./tutorial";

/** Callbacks of the main menu buttons (spec 45 §4). */
export interface MainMenuActions {
  /** Leaves the shell battle for a new skirmish against an AI of
   *  `difficulty` (spec 05 §9). */
  skirmish(difficulty: string, armies: ArmyChoice): void;
  /** The armies last picked (spec 53), the map's own on a first visit. */
  armies: ArmyChoice;
  /** Opens the save manager in load mode (spec 19 §5.5). */
  loadGame(): void;
  /** Starts a tutorial mission (spec 46). */
  tutorial(mission: TutorialMission): void;
  /** Starts a campaign mission (spec 48). */
  campaign(mission: CampaignMission): void;
  /** Missions won per campaign (spec 48 §4). */
  progress: CampaignProgress;
  /** `?campaign=` page to open first: a mission id or `<faction>-ending`. */
  openCampaign?: string | null;
  /** Current volume 0..100 of a bus (owner request 2026-11-04). */
  getVolume(channel: VolumeSliderChannel): number;
  /** Sets a bus volume 0..100. */
  setVolume(channel: VolumeSliderChannel, value: number): void;
}

/** Spec 05 §9: Zero Hour's skirmish armies, easiest first, plus Brutal. */
const DIFFICULTY_ROWS: [string, MessageKey][] = [
  ["easy", "mainMenu.difficultyEasy"],
  ["medium", "mainMenu.difficultyMedium"],
  ["hard", "mainMenu.difficultyHard"],
  ["brutal", "mainMenu.difficultyBrutal"],
];

const VOLUME_ROWS: [VolumeSliderChannel, MessageKey][] = [
  ["audioMaster", "menu.volumeMaster"],
  ["audioSfx", "menu.volumeSfx"],
  ["audioAmbient", "menu.volumeAmbient"],
  ["audioVoice", "menu.volumeVoice"],
  ["audioMusic", "menu.volumeMusic"],
];

function menuButton(id: string, text: string, action: () => void): HTMLElement {
  const button = document.createElement("button");
  button.id = id;
  button.type = "button";
  button.textContent = text;
  button.addEventListener("click", action);
  return button;
}

/** A labelled drop-down of armies (spec 53). */
function armyPicker(
  id: string,
  label: string,
  choices: readonly string[],
  current: string,
  onPick: (army: string) => void,
): HTMLElement {
  const wrapper = document.createElement("label");
  wrapper.className = "main-menu-army";
  wrapper.append(`${label} `);
  const select = document.createElement("select");
  select.id = id;
  for (const choice of choices) {
    const option = document.createElement("option");
    option.value = choice;
    option.textContent = factionLabel(choice);
    option.selected = choice === current;
    select.appendChild(option);
  }
  select.addEventListener("change", () => onPick(select.value));
  wrapper.appendChild(select);
  return wrapper;
}

/** The `#main-menu` overlay drawn over the AI-vs-AI shell battle (spec 45). */
export function createMainMenu(
  root: HTMLElement,
  actions: MainMenuActions,
): HTMLElement {
  const element = appendDiv(root, "main-menu");
  const panel = document.createElement("nav");
  panel.id = "main-menu-panel";
  const title = document.createElement("h1");
  title.id = "main-menu-title";
  title.textContent = t("mainMenu.title");
  const subtitle = document.createElement("p");
  subtitle.id = "main-menu-subtitle";
  subtitle.textContent = t("mainMenu.subtitle");
  panel.append(title, subtitle);
  const main = document.createElement("div");
  main.className = "main-menu-page";
  const tutorials = document.createElement("div");
  tutorials.className = "main-menu-page";
  tutorials.hidden = true;
  const sound = document.createElement("div");
  sound.className = "main-menu-page";
  sound.hidden = true;
  const campaigns = document.createElement("div");
  campaigns.className = "main-menu-page";
  campaigns.hidden = true;
  const profile = document.createElement("div");
  profile.className = "main-menu-page";
  profile.id = "main-menu-profile-page";
  profile.hidden = true;
  const skirmish = document.createElement("div");
  skirmish.className = "main-menu-page";
  skirmish.id = "main-menu-skirmish-page";
  skirmish.hidden = true;
  const show = (page: HTMLElement): void => {
    main.hidden = page !== main;
    skirmish.hidden = page !== skirmish;
    tutorials.hidden = page !== tutorials;
    sound.hidden = page !== sound;
    profile.hidden = page !== profile;
    campaigns.hidden = page !== campaigns;
    panel.hidden = false;
    briefing.hidden = true;
  };
  /** Army whose missions the campaign page lists; null lists the armies. */
  let army: CampaignFaction | null = null;
  const showCampaigns = (next: CampaignFaction | null = army): void => {
    army = next;
    fillCampaigns(campaigns, actions, openBriefing, army, showCampaigns);
    show(campaigns);
  };
  const briefing = createBriefing(element, () => showCampaigns());
  /** Spec 48 §4: the movie, briefing and objectives of `mission`. */
  function openBriefing(mission: CampaignMission): void {
    army = mission.faction as CampaignFaction;
    panel.hidden = true;
    briefing.mission(mission, () => actions.campaign(mission));
  }
  const buttons: [string, MessageKey, () => void][] = [
    ["main-menu-campaign", "mainMenu.campaign", () => showCampaigns(null)],
    ["main-menu-skirmish", "mainMenu.skirmish", () => show(skirmish)],
    // Spec 51 §2: opens the lobby, which creates a room and its invite link.
    [
      "main-menu-multiplayer",
      "mainMenu.multiplayer",
      () => window.location.assign("?mode=multiplayer"),
    ],
    ["main-menu-tutorials", "mainMenu.tutorials", () => show(tutorials)],
    ["main-menu-load", "mainMenu.loadGame", actions.loadGame],
    [
      "main-menu-profile",
      "mainMenu.profile",
      () => {
        fillProfile(profile, () => show(main));
        show(profile);
      },
    ],
    ["main-menu-sound", "menu.sound", () => show(sound)],
  ];
  for (const [id, key, action] of buttons) {
    main.appendChild(menuButton(id, t(key), action));
  }
  // Spec 46 §2: one group of missions per army.
  let faction = "";
  for (const mission of TUTORIALS) {
    if (mission.faction !== faction) {
      faction = mission.faction;
      const heading = document.createElement("h2");
      heading.textContent = t(`faction.${faction}` as MessageKey);
      tutorials.appendChild(heading);
    }
    tutorials.appendChild(
      menuButton(`main-menu-${mission.id}`, t(mission.title), () =>
        actions.tutorial(mission),
      ),
    );
  }
  tutorials.appendChild(
    menuButton("main-menu-back", t("mainMenu.back"), () => show(main)),
  );
  // Spec 53: pick both armies from every faction of the ruleset.
  const armies: ArmyChoice = { ...actions.armies };
  skirmish.append(
    armyPicker(
      "main-menu-army-player",
      t("mainMenu.yourArmy"),
      armyIds(),
      armies.player,
      (id) => {
        armies.player = id;
      },
    ),
    armyPicker(
      "main-menu-army-enemy",
      t("mainMenu.enemyArmy"),
      enemyArmyIds(),
      armies.enemy,
      (id) => {
        armies.enemy = id;
      },
    ),
  );
  // Spec 05 §9: pick the opponent's difficulty, as Zero Hour's skirmish slots.
  const opponent = document.createElement("h2");
  opponent.textContent = t("mainMenu.opponent");
  skirmish.appendChild(opponent);
  for (const [difficulty, key] of DIFFICULTY_ROWS) {
    skirmish.appendChild(
      menuButton(`main-menu-difficulty-${difficulty}`, t(key), () =>
        actions.skirmish(difficulty, { ...armies }),
      ),
    );
  }
  skirmish.appendChild(
    menuButton("main-menu-skirmish-back", t("mainMenu.back"), () => show(main)),
  );
  for (const [channel, key] of VOLUME_ROWS) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "range";
    input.min = "0";
    input.max = "100";
    input.id = `main-menu-${channel}`;
    const paint = (value: number): void => {
      label.textContent = t(key, { pct: value });
    };
    input.value = String(actions.getVolume(channel));
    paint(Number(input.value));
    input.addEventListener("input", () => {
      const value = Math.max(0, Math.min(100, Number(input.value) || 0));
      paint(value);
      actions.setVolume(channel, value);
    });
    sound.append(label, input);
  }
  sound.appendChild(
    menuButton("main-menu-sound-back", t("mainMenu.back"), () => show(main)),
  );
  panel.append(main, skirmish, tutorials, sound, campaigns, profile);
  element.appendChild(panel);
  const open = actions.openCampaign ?? null;
  const target = findCampaignMission(open);
  const ending = CAMPAIGNS.find((c) => open === `${c.faction}-ending`);
  const won = (faction: Campaign["faction"]) => actions.progress.won(faction);
  if (
    target !== null &&
    target.number <= won(target.faction as Campaign["faction"]) + 1
  ) {
    openBriefing(target);
  } else if (
    ending !== undefined &&
    won(ending.faction) >= ending.missions.length
  ) {
    panel.hidden = true;
    briefing.ending(ending);
  }
  return element;
}

/** `#main-menu-campaigns`: like Zero Hour's main menu, one button per army
 *  (every campaign is open from the start and independent), showing its
 *  progress or the hardest difficulty it was finished on; an army opens its
 *  aim and missions in order, where a mission opens once the one before it is
 *  won (spec 48 §4). */
function fillCampaigns(
  page: HTMLElement,
  actions: MainMenuActions,
  open: (mission: CampaignMission) => void,
  army: CampaignFaction | null,
  choose: (army: CampaignFaction | null) => void,
): void {
  page.replaceChildren();
  page.id = "main-menu-campaigns";
  const campaign = CAMPAIGNS.find((c) => c.faction === army);
  if (campaign === undefined) {
    for (const each of CAMPAIGNS) {
      const name = t(`faction.${each.faction}` as MessageKey);
      const won = actions.progress.won(each.faction);
      const honor = actions.progress.completed(each.faction);
      const label =
        honor !== null
          ? `✓ ${t("campaign.armyCompleted", { army: name, difficulty: t(`campaign.level.${honor}` as MessageKey) })}`
          : t("campaign.armyProgress", {
              army: name,
              won,
              total: each.missions.length,
            });
      page.appendChild(
        menuButton(`main-menu-campaign-${each.faction}`, label, () =>
          choose(each.faction),
        ),
      );
    }
    page.appendChild(
      menuButton("main-menu-campaign-back", t("mainMenu.back"), () =>
        window.location.assign(window.location.pathname),
      ),
    );
    return;
  }
  const heading = document.createElement("h2");
  heading.textContent = t(`faction.${campaign.faction}` as MessageKey);
  const aim = document.createElement("p");
  aim.className = "main-menu-aim";
  aim.textContent = t(campaign.aim);
  page.append(heading, aim);
  const won = actions.progress.won(campaign.faction);
  for (const mission of campaign.missions) {
    const locked = mission.number > won + 1;
    const mark = mission.number <= won ? "✓ " : locked ? "🔒 " : "";
    const button = menuButton(
      `main-menu-${mission.id}`,
      `${mark}${mission.number}. ${t(mission.title)}`,
      () => open(mission),
    );
    if (locked) {
      (button as HTMLButtonElement).disabled = true;
      button.title = t("campaign.locked");
    }
    page.appendChild(button);
  }
  if (won >= campaign.missions.length) {
    page.appendChild(
      menuButton(
        `main-menu-${campaign.faction}-ending`,
        t("campaign.epilogue"),
        () => window.location.assign(`?campaign=${campaign.faction}-ending`),
      ),
    );
  }
  page.appendChild(
    menuButton("main-menu-campaign-armies", t("mainMenu.back"), () =>
      choose(null),
    ),
  );
}

/** `#campaign-briefing`: the pre-mission screen of spec 48 §4, or the
 *  epilogue of a campaign. */
function createBriefing(
  root: HTMLElement,
  back: () => void,
): {
  hidden: boolean;
  mission(mission: CampaignMission, start: () => void): void;
  ending(campaign: Campaign): void;
} {
  const element = document.createElement("section");
  element.id = "campaign-briefing";
  element.hidden = true;
  root.appendChild(element);
  const section = (title: MessageKey, text: string, className: string) => {
    const heading = document.createElement("h3");
    heading.textContent = t(title);
    const body = document.createElement("p");
    body.className = className;
    body.textContent = text;
    element.append(heading, body);
  };
  const buttons = (rows: [string, MessageKey, () => void][]) => {
    const bar = document.createElement("div");
    bar.className = "campaign-briefing-buttons";
    for (const [id, key, action] of rows) {
      bar.appendChild(menuButton(id, t(key), action));
    }
    element.appendChild(bar);
  };
  const header = (faction: string, title: string, when: string) => {
    const army = document.createElement("p");
    army.className = "campaign-briefing-army";
    army.textContent = t(`faction.${faction}` as MessageKey);
    const heading = document.createElement("h2");
    heading.textContent = title;
    const date = document.createElement("p");
    date.className = "campaign-briefing-when";
    date.textContent = when;
    element.append(army, heading, date);
  };
  return {
    get hidden() {
      return element.hidden === true;
    },
    set hidden(value: boolean) {
      element.hidden = value;
    },
    mission(mission, start) {
      element.replaceChildren();
      const title = t("campaign.missionTitle", {
        number: mission.number,
        title: t(mission.title),
      });
      header(mission.faction, title, t(mission.when));
      section("campaign.video", t(mission.video), "campaign-briefing-video");
      section(
        "campaign.briefing",
        t(mission.briefing),
        "campaign-briefing-text",
      );
      const heading = document.createElement("h3");
      heading.textContent = t("campaign.objectives");
      const list = document.createElement("ol");
      for (const goal of mission.goals) {
        const item = document.createElement("li");
        item.textContent = goalText(goal);
        list.appendChild(item);
      }
      element.append(heading, list);
      const levels = document.createElement("div");
      levels.id = "campaign-briefing-difficulty";
      levels.className = "campaign-briefing-buttons";
      const marks: [string, HTMLElement][] = [];
      const refresh = (current: string) => {
        for (const [level, button] of marks) {
          button.setAttribute("aria-pressed", String(level === current));
        }
      };
      for (const [level, key] of DIFFICULTY_ROWS) {
        const button = menuButton(
          `campaign-briefing-difficulty-${level}`,
          t(key),
          () => {
            writeCampaignDifficulty(level as CampaignDifficulty);
            refresh(level);
          },
        );
        marks.push([level, button]);
        levels.appendChild(button);
      }
      refresh(readCampaignDifficulty());
      const levelsHeading = document.createElement("h3");
      levelsHeading.textContent = t("campaign.difficulty");
      element.append(levelsHeading, levels);
      buttons([
        ["campaign-briefing-start", "campaign.start", start],
        ["campaign-briefing-back", "mainMenu.back", back],
      ]);
      element.hidden = false;
      element.scrollTop = 0;
    },
    ending(campaign) {
      element.replaceChildren();
      header(campaign.faction, t("campaign.epilogue"), "");
      section("campaign.video", t(campaign.ending), "campaign-briefing-video");
      buttons([["campaign-briefing-back", "mainMenu.back", back]]);
      element.hidden = false;
    },
  };
}

/** Spec 59: `#main-menu-profile-page`: name, colour, match statistics and
 *  export / import of the local profile. */
function fillProfile(page: HTMLElement, back: () => void): void {
  const profile = loadProfile();
  page.replaceChildren();
  const field = (labelKey: MessageKey, input: HTMLInputElement): void => {
    const label = document.createElement("label");
    label.textContent = t(labelKey);
    label.appendChild(input);
    page.appendChild(label);
  };
  const name = document.createElement("input");
  name.id = "profile-name";
  name.type = "text";
  name.maxLength = MAX_NAME_LENGTH;
  name.value = profile.name;
  const colour = document.createElement("input");
  colour.id = "profile-colour";
  colour.type = "color";
  colour.value = profile.colour;
  const save = (): void => {
    saveProfile({
      ...loadProfile(),
      name: name.value,
      colour: colour.value,
    });
  };
  name.addEventListener("change", save);
  colour.addEventListener("input", save);
  field("profile.name", name);
  field("profile.colour", colour);

  const stats = document.createElement("p");
  stats.id = "profile-stats";
  stats.className = "main-menu-aim";
  const sum = totals(profile);
  const lines =
    sum.played === 0
      ? [t("profile.noStats")]
      : [
          t("profile.stats", { ...sum }),
          ...Object.entries(profile.stats).map(([faction, record]) =>
            t("profile.faction", {
              faction: t(`faction.${faction}` as MessageKey),
              ...record,
            }),
          ),
        ];
  stats.append(
    ...lines.flatMap((line, i) =>
      i === 0 ? [line] : [document.createElement("br"), line],
    ),
  );
  page.appendChild(stats);

  const status = document.createElement("p");
  status.id = "profile-status";
  status.className = "main-menu-aim";
  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = "application/json,.json";
  picker.id = "profile-file";
  picker.hidden = true;
  picker.addEventListener("change", () => {
    const file = picker.files?.[0];
    if (file === undefined) return;
    void file.text().then((text) => {
      const ok = importProfile(text);
      picker.value = "";
      if (!ok) {
        status.textContent = t("profile.importFailed");
        return;
      }
      fillProfile(page, back);
      const note = page.querySelector("#profile-status");
      if (note !== null) note.textContent = t("profile.imported");
    });
  });
  page.append(
    menuButton("profile-export", t("profile.export"), () => {
      save();
      const url = URL.createObjectURL(
        new Blob([exportProfile()], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = t("profile.fileName");
      link.click();
      URL.revokeObjectURL(url);
    }),
    menuButton("profile-import", t("profile.import"), () => picker.click()),
    picker,
    status,
    menuButton("profile-back", t("mainMenu.back"), back),
  );
}
