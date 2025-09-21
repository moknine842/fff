// server/index.ts
import express2 from "express";

// server/routes.ts
import { createServer } from "http";
import { WebSocketServer, WebSocket } from "ws";

// server/storage.ts
import { randomUUID } from "crypto";
var MemStorage = class {
  rooms;
  players;
  missions;
  accusations;
  constructor() {
    this.rooms = /* @__PURE__ */ new Map();
    this.players = /* @__PURE__ */ new Map();
    this.missions = /* @__PURE__ */ new Map();
    this.accusations = /* @__PURE__ */ new Map();
  }
  // Room operations
  async createRoom(insertRoom) {
    const id = randomUUID();
    const code = this.generateRoomCode();
    const room = {
      ...insertRoom,
      id,
      code,
      maxPlayers: insertRoom.maxPlayers || 8,
      gameTimer: insertRoom.gameTimer || 600,
      settings: insertRoom.settings || null,
      status: "lobby",
      createdAt: /* @__PURE__ */ new Date()
    };
    this.rooms.set(id, room);
    return room;
  }
  async getRoomByCode(code) {
    return Array.from(this.rooms.values()).find((room) => room.code === code);
  }
  async getRoom(id) {
    return this.rooms.get(id);
  }
  async updateRoomStatus(id, status) {
    const room = this.rooms.get(id);
    if (room) {
      room.status = status;
      this.rooms.set(id, room);
    }
  }
  // Player operations
  async createPlayer(insertPlayer) {
    const id = randomUUID();
    const player = {
      ...insertPlayer,
      id,
      isHost: insertPlayer.isHost || false,
      isAlive: true,
      strikes: 0,
      mission: null,
      missionCompleted: false,
      joinedAt: /* @__PURE__ */ new Date()
    };
    this.players.set(id, player);
    return player;
  }
  async getPlayer(id) {
    return this.players.get(id);
  }
  async getPlayersByRoom(roomId) {
    return Array.from(this.players.values()).filter((player) => player.roomId === roomId);
  }
  async updatePlayerStrikes(id, strikes) {
    const player = this.players.get(id);
    if (player) {
      player.strikes = strikes;
      if (strikes >= 3) {
        player.isAlive = false;
      }
      this.players.set(id, player);
    }
  }
  async updatePlayerStatus(id, isAlive) {
    const player = this.players.get(id);
    if (player) {
      player.isAlive = isAlive;
      this.players.set(id, player);
    }
  }
  async updatePlayerMission(id, mission, completed = false) {
    const player = this.players.get(id);
    if (player) {
      player.mission = mission;
      player.missionCompleted = completed;
      this.players.set(id, player);
    }
  }
  // Mission operations
  async createMission(insertMission) {
    const id = randomUUID();
    const mission = {
      ...insertMission,
      id,
      assignedToId: null,
      isAssigned: false,
      createdAt: /* @__PURE__ */ new Date()
    };
    this.missions.set(id, mission);
    return mission;
  }
  async getMissionsByRoom(roomId) {
    return Array.from(this.missions.values()).filter((mission) => mission.roomId === roomId);
  }
  async getUnassignedMissions(roomId) {
    return Array.from(this.missions.values()).filter(
      (mission) => mission.roomId === roomId && !mission.isAssigned
    );
  }
  async assignMission(missionId, playerId) {
    const mission = this.missions.get(missionId);
    if (mission) {
      mission.assignedToId = playerId;
      mission.isAssigned = true;
      this.missions.set(missionId, mission);
    }
  }
  // Accusation operations
  async createAccusation(insertAccusation) {
    const id = randomUUID();
    const accusation = {
      ...insertAccusation,
      id,
      isCorrect: null,
      createdAt: /* @__PURE__ */ new Date()
    };
    this.accusations.set(id, accusation);
    return accusation;
  }
  async getAccusationsByRoom(roomId) {
    return Array.from(this.accusations.values()).filter((accusation) => accusation.roomId === roomId);
  }
  async updateAccusationResult(id, isCorrect) {
    const accusation = this.accusations.get(id);
    if (accusation) {
      accusation.isCorrect = isCorrect;
      this.accusations.set(id, accusation);
    }
  }
  // Game state
  async getGameState(roomId) {
    const players2 = await this.getPlayersByRoom(roomId);
    const accusations2 = await this.getAccusationsByRoom(roomId);
    const room = await this.getRoom(roomId);
    return {
      timeRemaining: room?.gameTimer || 600,
      playersAlive: players2.filter((p) => p.isAlive).length,
      totalPlayers: players2.length,
      accusations: accusations2.length
    };
  }
  generateRoomCode() {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }
};
var storage = new MemStorage();

// shared/schema.ts
import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, boolean, timestamp, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
var rooms = pgTable("rooms", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  code: varchar("code", { length: 6 }).notNull().unique(),
  name: text("name").notNull(),
  hostId: varchar("host_id").notNull(),
  maxPlayers: integer("max_players").notNull().default(8),
  gameTimer: integer("game_timer").notNull().default(600),
  // seconds
  status: text("status").notNull().default("lobby"),
  // lobby, playing, finished
  settings: jsonb("settings").$type(),
  createdAt: timestamp("created_at").defaultNow()
});
var players = pgTable("players", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  roomId: varchar("room_id").notNull().references(() => rooms.id),
  name: text("name").notNull(),
  isHost: boolean("is_host").notNull().default(false),
  isAlive: boolean("is_alive").notNull().default(true),
  strikes: integer("strikes").notNull().default(0),
  mission: text("mission"),
  missionCompleted: boolean("mission_completed").notNull().default(false),
  joinedAt: timestamp("joined_at").defaultNow()
});
var missions = pgTable("missions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  roomId: varchar("room_id").notNull().references(() => rooms.id),
  authorId: varchar("author_id").notNull().references(() => players.id),
  assignedToId: varchar("assigned_to_id").references(() => players.id),
  content: text("content").notNull(),
  isAssigned: boolean("is_assigned").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow()
});
var accusations = pgTable("accusations", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  roomId: varchar("room_id").notNull().references(() => rooms.id),
  accuserId: varchar("accuser_id").notNull().references(() => players.id),
  accusedId: varchar("accused_id").notNull().references(() => players.id),
  guess: text("guess").notNull(),
  isCorrect: boolean("is_correct"),
  createdAt: timestamp("created_at").defaultNow()
});
var insertRoomSchema = createInsertSchema(rooms).pick({
  name: true,
  hostId: true,
  maxPlayers: true,
  gameTimer: true,
  settings: true
});
var insertPlayerSchema = createInsertSchema(players).pick({
  roomId: true,
  name: true,
  isHost: true
});
var insertMissionSchema = createInsertSchema(missions).pick({
  roomId: true,
  authorId: true,
  content: true
});
var insertAccusationSchema = createInsertSchema(accusations).pick({
  roomId: true,
  accuserId: true,
  accusedId: true,
  guess: true
});

// shared/missions.ts
var MISSION_DATABASE = [
  // Easy Missions (100)
  { id: "easy_001", content: "Touch your nose 3 times during the game", difficulty: "easy" },
  { id: "easy_002", content: 'Say "interesting" at least twice', difficulty: "easy" },
  { id: "easy_003", content: "Mention the weather once", difficulty: "easy" },
  { id: "easy_004", content: "Ask someone about their favorite food", difficulty: "easy" },
  { id: "easy_005", content: "Compliment someone's shirt or clothing", difficulty: "easy" },
  { id: "easy_006", content: "Yawn at least once during the game", difficulty: "easy" },
  { id: "easy_007", content: 'Say the word "amazing" three times', difficulty: "easy" },
  { id: "easy_008", content: "Stretch your arms above your head", difficulty: "easy" },
  { id: "easy_009", content: "Ask what time it is", difficulty: "easy" },
  { id: "easy_010", content: "Mention a type of animal", difficulty: "easy" },
  { id: "easy_011", content: 'Say "exactly" in response to something', difficulty: "easy" },
  { id: "easy_012", content: "Touch your ear once", difficulty: "easy" },
  { id: "easy_013", content: "Ask if anyone is thirsty", difficulty: "easy" },
  { id: "easy_014", content: 'Say the word "definitely" twice', difficulty: "easy" },
  { id: "easy_015", content: "Mention a color other than black or white", difficulty: "easy" },
  { id: "easy_016", content: "Clear your throat loudly once", difficulty: "easy" },
  { id: "easy_017", content: "Ask someone about their favorite movie", difficulty: "easy" },
  { id: "easy_018", content: 'Say "good point" to someone', difficulty: "easy" },
  { id: "easy_019", content: "Mention a day of the week", difficulty: "easy" },
  { id: "easy_020", content: "Ask if anyone has seen your phone", difficulty: "easy" },
  { id: "easy_021", content: 'Say "I wonder" at the start of a sentence', difficulty: "easy" },
  { id: "easy_022", content: "Mention food you ate today", difficulty: "easy" },
  { id: "easy_023", content: "Ask someone how their day was", difficulty: "easy" },
  { id: "easy_024", content: `Say "that's wild" in response to something`, difficulty: "easy" },
  { id: "easy_025", content: "Mention a number between 10 and 20", difficulty: "easy" },
  { id: "easy_026", content: "Ask if anyone wants water", difficulty: "easy" },
  { id: "easy_027", content: 'Say "true that" to agree with someone', difficulty: "easy" },
  { id: "easy_028", content: "Mention your favorite season", difficulty: "easy" },
  { id: "easy_029", content: "Ask what everyone's plans are later", difficulty: "easy" },
  { id: "easy_030", content: 'Say "no way" in surprise', difficulty: "easy" },
  { id: "easy_031", content: "Mention a type of music you like", difficulty: "easy" },
  { id: "easy_032", content: "Ask someone if they're comfortable", difficulty: "easy" },
  { id: "easy_033", content: 'Say "for sure" twice during the game', difficulty: "easy" },
  { id: "easy_034", content: "Mention a place you've been to", difficulty: "easy" },
  { id: "easy_035", content: "Ask if anyone needs anything", difficulty: "easy" },
  { id: "easy_036", content: 'Say "I see" when someone explains something', difficulty: "easy" },
  { id: "easy_037", content: "Mention your favorite drink", difficulty: "easy" },
  { id: "easy_038", content: "Ask someone about their weekend", difficulty: "easy" },
  { id: "easy_039", content: 'Say "makes sense" in response', difficulty: "easy" },
  { id: "easy_040", content: "Mention something you saw on TV", difficulty: "easy" },
  { id: "easy_041", content: "Ask if it's too hot or cold in the room", difficulty: "easy" },
  { id: "easy_042", content: 'Say "right on" to someone', difficulty: "easy" },
  { id: "easy_043", content: "Mention a hobby you have", difficulty: "easy" },
  { id: "easy_044", content: "Ask someone their age (politely)", difficulty: "easy" },
  { id: "easy_045", content: 'Say "cool beans" once', difficulty: "easy" },
  { id: "easy_046", content: "Mention your hometown", difficulty: "easy" },
  { id: "easy_047", content: "Ask if anyone has siblings", difficulty: "easy" },
  { id: "easy_048", content: 'Say "totally" twice', difficulty: "easy" },
  { id: "easy_049", content: "Mention a book you've read", difficulty: "easy" },
  { id: "easy_050", content: "Ask what everyone does for work", difficulty: "easy" },
  { id: "easy_051", content: `Say "that's crazy" about something`, difficulty: "easy" },
  { id: "easy_052", content: "Mention your favorite restaurant", difficulty: "easy" },
  { id: "easy_053", content: "Ask if anyone has pets", difficulty: "easy" },
  { id: "easy_054", content: 'Say "oh wow" in surprise', difficulty: "easy" },
  { id: "easy_055", content: "Mention a sport you like watching", difficulty: "easy" },
  { id: "easy_056", content: "Ask someone about their family", difficulty: "easy" },
  { id: "easy_057", content: 'Say "I hear you" when someone speaks', difficulty: "easy" },
  { id: "easy_058", content: "Mention your favorite app", difficulty: "easy" },
  { id: "easy_059", content: "Ask what time everyone usually wakes up", difficulty: "easy" },
  { id: "easy_060", content: 'Say "fair enough" in response', difficulty: "easy" },
  { id: "easy_061", content: "Mention something funny that happened recently", difficulty: "easy" },
  { id: "easy_062", content: "Ask if anyone drives or takes public transport", difficulty: "easy" },
  { id: "easy_063", content: 'Say "sounds good" to a suggestion', difficulty: "easy" },
  { id: "easy_064", content: "Mention your favorite ice cream flavor", difficulty: "easy" },
  { id: "easy_065", content: "Ask about everyone's morning routine", difficulty: "easy" },
  { id: "easy_066", content: 'Say "word" to agree with someone', difficulty: "easy" },
  { id: "easy_067", content: "Mention a celebrity you find attractive", difficulty: "easy" },
  { id: "easy_068", content: "Ask if anyone has traveled recently", difficulty: "easy" },
  { id: "easy_069", content: 'Say "bet" in response to something', difficulty: "easy" },
  { id: "easy_070", content: "Mention your favorite pizza topping", difficulty: "easy" },
  { id: "easy_071", content: "Ask what everyone's biggest fear is", difficulty: "easy" },
  { id: "easy_072", content: 'Say "my bad" if you make a mistake', difficulty: "easy" },
  { id: "easy_073", content: "Mention a song you have stuck in your head", difficulty: "easy" },
  { id: "easy_074", content: "Ask if anyone is left-handed", difficulty: "easy" },
  { id: "easy_075", content: 'Say "facts" when someone says something true', difficulty: "easy" },
  { id: "easy_076", content: "Mention your favorite childhood TV show", difficulty: "easy" },
  { id: "easy_077", content: "Ask about everyone's dream vacation", difficulty: "easy" },
  { id: "easy_078", content: 'Say "I feel that" when relating to someone', difficulty: "easy" },
  { id: "easy_079", content: "Mention your biggest pet peeve", difficulty: "easy" },
  { id: "easy_080", content: "Ask if anyone has any allergies", difficulty: "easy" },
  { id: "easy_081", content: 'Say "periodt" to emphasize something', difficulty: "easy" },
  { id: "easy_082", content: "Mention your favorite holiday", difficulty: "easy" },
  { id: "easy_083", content: "Ask what everyone wanted to be when they grew up", difficulty: "easy" },
  { id: "easy_084", content: 'Say "lowkey" when expressing an opinion', difficulty: "easy" },
  { id: "easy_085", content: "Mention your favorite social media platform", difficulty: "easy" },
  { id: "easy_086", content: "Ask if anyone has broken a bone", difficulty: "easy" },
  { id: "easy_087", content: 'Say "no cap" when being serious', difficulty: "easy" },
  { id: "easy_088", content: "Mention your favorite type of weather", difficulty: "easy" },
  { id: "easy_089", content: "Ask about everyone's coffee or tea preference", difficulty: "easy" },
  { id: "easy_090", content: 'Say "that hits different" about something', difficulty: "easy" },
  { id: "easy_091", content: "Mention your favorite decade of music", difficulty: "easy" },
  { id: "easy_092", content: "Ask if anyone is a morning or night person", difficulty: "easy" },
  { id: "easy_093", content: 'Say "say less" when agreeing to something', difficulty: "easy" },
  { id: "easy_094", content: "Mention your favorite board game", difficulty: "easy" },
  { id: "easy_095", content: "Ask what superpower everyone would want", difficulty: "easy" },
  { id: "easy_096", content: 'Say "it be like that sometimes"', difficulty: "easy" },
  { id: "easy_097", content: "Mention your favorite type of cuisine", difficulty: "easy" },
  { id: "easy_098", content: "Ask if anyone has any hidden talents", difficulty: "easy" },
  { id: "easy_099", content: 'Say "living for it" about something you enjoy', difficulty: "easy" },
  { id: "easy_100", content: "Mention what you're most grateful for today", difficulty: "easy" },
  // Medium Missions (100)
  { id: "medium_001", content: 'Get someone to say the word "purple" without asking directly', difficulty: "medium" },
  { id: "medium_002", content: "Make someone laugh by telling a joke or funny story", difficulty: "medium" },
  { id: "medium_003", content: "Get two other players to high-five each other", difficulty: "medium" },
  { id: "medium_004", content: "Convince someone to change their sitting position", difficulty: "medium" },
  { id: "medium_005", content: "Get someone to mention their favorite number", difficulty: "medium" },
  { id: "medium_006", content: "Make everyone in the room clap at the same time", difficulty: "medium" },
  { id: "medium_007", content: "Get someone to stand up and do a small dance move", difficulty: "medium" },
  { id: "medium_008", content: "Convince someone to share an embarrassing childhood memory", difficulty: "medium" },
  { id: "medium_009", content: 'Get someone to say "banana" three times in one sentence', difficulty: "medium" },
  { id: "medium_010", content: "Make someone admit they've never seen a popular movie", difficulty: "medium" },
  { id: "medium_011", content: "Get two people to switch seats without them realizing why", difficulty: "medium" },
  { id: "medium_012", content: "Convince someone to show you their phone wallpaper", difficulty: "medium" },
  { id: "medium_013", content: "Get someone to sing a few lines of any song", difficulty: "medium" },
  { id: "medium_014", content: "Make someone reveal their biggest irrational fear", difficulty: "medium" },
  { id: "medium_015", content: "Get someone to do an impression of a celebrity", difficulty: "medium" },
  { id: "medium_016", content: "Convince someone to share their most used emoji", difficulty: "medium" },
  { id: "medium_017", content: "Get someone to admit to stalking someone on social media", difficulty: "medium" },
  { id: "medium_018", content: "Make someone reveal what they had for breakfast", difficulty: "medium" },
  { id: "medium_019", content: "Get someone to show you their best dance move", difficulty: "medium" },
  { id: "medium_020", content: "Convince someone to share their most controversial food opinion", difficulty: "medium" },
  { id: "medium_021", content: "Get someone to admit they've never been to a popular place", difficulty: "medium" },
  { id: "medium_022", content: "Make someone reveal their guilty pleasure TV show", difficulty: "medium" },
  { id: "medium_023", content: "Get someone to do their best animal impression", difficulty: "medium" },
  { id: "medium_024", content: "Convince someone to share their weirdest habit", difficulty: "medium" },
  { id: "medium_025", content: "Get someone to admit to having a crush on a fictional character", difficulty: "medium" },
  { id: "medium_026", content: "Make someone reveal their most embarrassing autocorrect fail", difficulty: "medium" },
  { id: "medium_027", content: 'Get someone to show their best "serious face"', difficulty: "medium" },
  { id: "medium_028", content: "Convince someone to share what they wanted to be when they were 5", difficulty: "medium" },
  { id: "medium_029", content: "Get someone to admit to crying during a kids' movie", difficulty: "medium" },
  { id: "medium_030", content: "Make someone reveal their most irrational purchase", difficulty: "medium" },
  { id: "medium_031", content: "Get someone to do a cartwheel or attempt one", difficulty: "medium" },
  { id: "medium_032", content: "Convince someone to share their strangest dream", difficulty: "medium" },
  { id: "medium_033", content: "Get someone to admit to talking to themselves regularly", difficulty: "medium" },
  { id: "medium_034", content: "Make someone reveal their secret talent", difficulty: "medium" },
  { id: "medium_035", content: "Get someone to show their best poker face", difficulty: "medium" },
  { id: "medium_036", content: "Convince someone to share their most used app", difficulty: "medium" },
  { id: "medium_037", content: "Get someone to admit to binge-watching an entire series in one day", difficulty: "medium" },
  { id: "medium_038", content: "Make someone reveal what they do when no one is watching", difficulty: "medium" },
  { id: "medium_039", content: "Get someone to show their best runway walk", difficulty: "medium" },
  { id: "medium_040", content: "Convince someone to share their worst cooking disaster", difficulty: "medium" },
  { id: "medium_041", content: "Get someone to admit to having an imaginary friend as a kid", difficulty: "medium" },
  { id: "medium_042", content: 'Make someone reveal their biggest "what if" scenario', difficulty: "medium" },
  { id: "medium_043", content: "Get someone to do their best evil laugh", difficulty: "medium" },
  { id: "medium_044", content: "Convince someone to share their most awkward date story", difficulty: "medium" },
  { id: "medium_045", content: "Get someone to admit to believing in a conspiracy theory", difficulty: "medium" },
  { id: "medium_046", content: "Make someone reveal what they google the most", difficulty: "medium" },
  { id: "medium_047", content: "Get someone to show their best superhero pose", difficulty: "medium" },
  { id: "medium_048", content: "Convince someone to share their most embarrassing typo", difficulty: "medium" },
  { id: "medium_049", content: "Get someone to admit to having a weird food combination they love", difficulty: "medium" },
  { id: "medium_050", content: "Make someone reveal their strangest fear", difficulty: "medium" },
  { id: "medium_051", content: "Get someone to do their best magic trick", difficulty: "medium" },
  { id: "medium_052", content: "Convince someone to share what they'd do with a million dollars", difficulty: "medium" },
  { id: "medium_053", content: "Get someone to admit to stalking an ex on social media", difficulty: "medium" },
  { id: "medium_054", content: "Make someone reveal their most embarrassing nickname", difficulty: "medium" },
  { id: "medium_055", content: 'Get someone to show their best "shocked" expression', difficulty: "medium" },
  { id: "medium_056", content: "Convince someone to share their weirdest google search", difficulty: "medium" },
  { id: "medium_057", content: "Get someone to admit to talking to their pet like a person", difficulty: "medium" },
  { id: "medium_058", content: "Make someone reveal what they collect or used to collect", difficulty: "medium" },
  { id: "medium_059", content: "Get someone to do their best robot impression", difficulty: "medium" },
  { id: "medium_060", content: "Convince someone to share their biggest regret purchase", difficulty: "medium" },
  { id: "medium_061", content: "Get someone to admit to having a celebrity crush over age 60", difficulty: "medium" },
  { id: "medium_062", content: "Make someone reveal their most used excuse", difficulty: "medium" },
  { id: "medium_063", content: 'Get someone to show their best "angry" face', difficulty: "medium" },
  { id: "medium_064", content: "Convince someone to share what they do in the shower besides wash", difficulty: "medium" },
  { id: "medium_065", content: "Get someone to admit to eating something weird as a kid", difficulty: "medium" },
  { id: "medium_066", content: "Make someone reveal their most embarrassing autocorrect", difficulty: "medium" },
  { id: "medium_067", content: "Get someone to do their best meditation pose", difficulty: "medium" },
  { id: "medium_068", content: "Convince someone to share their worst hairstyle phase", difficulty: "medium" },
  { id: "medium_069", content: "Get someone to admit to having a weird talent", difficulty: "medium" },
  { id: "medium_070", content: "Make someone reveal what they do when they can't sleep", difficulty: "medium" },
  { id: "medium_071", content: 'Get someone to show their best "confused" look', difficulty: "medium" },
  { id: "medium_072", content: "Convince someone to share their strangest habit as a child", difficulty: "medium" },
  { id: "medium_073", content: "Get someone to admit to practicing conversations in the mirror", difficulty: "medium" },
  { id: "medium_074", content: "Make someone reveal their biggest irrational pet peeve", difficulty: "medium" },
  { id: "medium_075", content: "Get someone to do their best old person impression", difficulty: "medium" },
  { id: "medium_076", content: "Convince someone to share what they'd name their autobiography", difficulty: "medium" },
  { id: "medium_077", content: "Get someone to admit to believing in ghosts or aliens", difficulty: "medium" },
  { id: "medium_078", content: "Make someone reveal their most embarrassing moment from school", difficulty: "medium" },
  { id: "medium_079", content: 'Get someone to show their best "thinking" pose', difficulty: "medium" },
  { id: "medium_080", content: "Convince someone to share their weirdest dream job", difficulty: "medium" },
  { id: "medium_081", content: "Get someone to admit to having an unusual phobia", difficulty: "medium" },
  { id: "medium_082", content: "Make someone reveal what they'd do if they were invisible for a day", difficulty: "medium" },
  { id: "medium_083", content: "Get someone to do their best baby voice", difficulty: "medium" },
  { id: "medium_084", content: "Convince someone to share their most embarrassing text sent to wrong person", difficulty: "medium" },
  { id: "medium_085", content: "Get someone to admit to having a weird ritual or superstition", difficulty: "medium" },
  { id: "medium_086", content: "Make someone reveal what they do when they're home alone", difficulty: "medium" },
  { id: "medium_087", content: "Get someone to show their best dramatic death scene", difficulty: "medium" },
  { id: "medium_088", content: "Convince someone to share their strangest internet rabbit hole", difficulty: "medium" },
  { id: "medium_089", content: "Get someone to admit to talking to inanimate objects", difficulty: "medium" },
  { id: "medium_090", content: "Make someone reveal their biggest fashion regret", difficulty: "medium" },
  { id: "medium_091", content: "Get someone to do their best opera singer impression", difficulty: "medium" },
  { id: "medium_092", content: "Convince someone to share what they'd put in a time capsule", difficulty: "medium" },
  { id: "medium_093", content: "Get someone to admit to having an unusual collection", difficulty: "medium" },
  { id: "medium_094", content: "Make someone reveal their most irrational fear from childhood", difficulty: "medium" },
  { id: "medium_095", content: 'Get someone to show their best "flirting" face', difficulty: "medium" },
  { id: "medium_096", content: "Convince someone to share their weirdest recurring dream", difficulty: "medium" },
  { id: "medium_097", content: "Get someone to admit to doing something embarrassing when they thought no one was looking", difficulty: "medium" },
  { id: "medium_098", content: "Make someone reveal what they'd do if they won the lottery tomorrow", difficulty: "medium" },
  { id: "medium_099", content: "Get someone to do their best news anchor impression", difficulty: "medium" },
  { id: "medium_100", content: "Convince someone to share their most embarrassing moment in front of their crush", difficulty: "medium" },
  // Hard Missions (100)
  { id: "hard_001", content: 'Get everyone to form a human pyramid without saying the words "pyramid" or "stack"', difficulty: "hard" },
  { id: "hard_002", content: "Convince someone to give you their phone for 30 seconds without explaining why", difficulty: "hard" },
  { id: "hard_003", content: "Get two people to have a 2-minute conversation entirely in questions", difficulty: "hard" },
  { id: "hard_004", content: "Make everyone close their eyes and keep them closed for 1 full minute", difficulty: "hard" },
  { id: "hard_005", content: "Get someone to confess their deepest secret without directly asking for it", difficulty: "hard" },
  { id: "hard_006", content: "Convince everyone to sit in complete silence for 2 minutes", difficulty: "hard" },
  { id: "hard_007", content: "Get someone to give you something from their pocket or bag", difficulty: "hard" },
  { id: "hard_008", content: "Make someone tell a lie and get everyone else to believe it", difficulty: "hard" },
  { id: "hard_009", content: "Get everyone to do exactly what you do for 1 minute (Simon Says style)", difficulty: "hard" },
  { id: "hard_010", content: "Convince someone to let you tie their shoelaces in a bow", difficulty: "hard" },
  { id: "hard_011", content: "Get two people to switch clothes (at least one item each)", difficulty: "hard" },
  { id: "hard_012", content: "Make someone reveal their biggest secret crush from school", difficulty: "hard" },
  { id: "hard_013", content: "Get everyone to speak in accents for 3 minutes without breaking character", difficulty: "hard" },
  { id: "hard_014", content: "Convince someone to write your name on their hand", difficulty: "hard" },
  { id: "hard_015", content: "Get someone to admit to doing something illegal (even if minor)", difficulty: "hard" },
  { id: "hard_016", content: "Make everyone stand on one foot at the same time for 30 seconds", difficulty: "hard" },
  { id: "hard_017", content: "Get someone to give you their most prized possession temporarily", difficulty: "hard" },
  { id: "hard_018", content: "Convince someone to reveal who they would call if they had 24 hours to live", difficulty: "hard" },
  { id: "hard_019", content: "Get everyone to hold hands in a circle for 1 minute", difficulty: "hard" },
  { id: "hard_020", content: "Make someone admit to something they've never told anyone", difficulty: "hard" },
  { id: "hard_021", content: "Get someone to let you look through their photos for 1 minute", difficulty: "hard" },
  { id: "hard_022", content: "Convince everyone to only communicate through gestures for 2 minutes", difficulty: "hard" },
  { id: "hard_023", content: "Get someone to reveal their bank account balance or salary", difficulty: "hard" },
  { id: "hard_024", content: "Make someone do 10 push-ups or jumping jacks right now", difficulty: "hard" },
  { id: "hard_025", content: "Get everyone to trust fall with the person next to them", difficulty: "hard" },
  { id: "hard_026", content: "Convince someone to let you style their hair", difficulty: "hard" },
  { id: "hard_027", content: "Get someone to admit who they've stalked most on social media", difficulty: "hard" },
  { id: "hard_028", content: "Make everyone sit on the floor for the rest of the game", difficulty: "hard" },
  { id: "hard_029", content: "Get someone to reveal their most embarrassing Google search history", difficulty: "hard" },
  { id: "hard_030", content: "Convince someone to give you a piggyback ride", difficulty: "hard" },
  { id: "hard_031", content: "Get everyone to tell you their middle name", difficulty: "hard" },
  { id: "hard_032", content: "Make someone admit to lying to their parents about something recent", difficulty: "hard" },
  { id: "hard_033", content: "Get someone to let you send a text from their phone to anyone", difficulty: "hard" },
  { id: "hard_034", content: "Convince everyone to close their eyes and let you rearrange where they're sitting", difficulty: "hard" },
  { id: "hard_035", content: "Get someone to reveal the last person they cried about", difficulty: "hard" },
  { id: "hard_036", content: "Make someone do an embarrassing dance for 30 seconds", difficulty: "hard" },
  { id: "hard_037", content: "Get everyone to stand up and massage the shoulders of the person next to them", difficulty: "hard" },
  { id: "hard_038", content: "Convince someone to let you go through their camera roll for 1 minute", difficulty: "hard" },
  { id: "hard_039", content: "Get someone to admit their biggest insecurity", difficulty: "hard" },
  { id: "hard_040", content: "Make everyone switch seats and stay there for the rest of the game", difficulty: "hard" },
  { id: "hard_041", content: "Get someone to reveal who they're currently crushing on", difficulty: "hard" },
  { id: "hard_042", content: "Convince someone to let you post something on their social media", difficulty: "hard" },
  { id: "hard_043", content: "Get everyone to share their most embarrassing moment out loud", difficulty: "hard" },
  { id: "hard_044", content: "Make someone admit to something they've stolen", difficulty: "hard" },
  { id: "hard_045", content: "Get someone to give you their shoes for the rest of the game", difficulty: "hard" },
  { id: "hard_046", content: "Convince everyone to only speak in rhymes for 3 minutes", difficulty: "hard" },
  { id: "hard_047", content: "Get someone to reveal their biggest regret in life", difficulty: "hard" },
  { id: "hard_048", content: "Make someone let you choose their outfit for tomorrow", difficulty: "hard" },
  { id: "hard_049", content: "Get everyone to form a conga line and dance around the room", difficulty: "hard" },
  { id: "hard_050", content: "Convince someone to admit who they would cheat on their partner with", difficulty: "hard" },
  { id: "hard_051", content: "Get someone to let you read their last 5 text messages out loud", difficulty: "hard" },
  { id: "hard_052", content: "Make everyone crawl on hands and knees to a different spot in the room", difficulty: "hard" },
  { id: "hard_053", content: "Get someone to reveal the biggest lie they've told this year", difficulty: "hard" },
  { id: "hard_054", content: "Convince someone to let you draw on their face with a pen", difficulty: "hard" },
  { id: "hard_055", content: "Get everyone to tell you a secret about another person in the room", difficulty: "hard" },
  { id: "hard_056", content: "Make someone admit to cheating on a test or assignment", difficulty: "hard" },
  { id: "hard_057", content: "Get someone to give you their credit card (just to hold, not use)", difficulty: "hard" },
  { id: "hard_058", content: "Convince everyone to take off their shoes and socks", difficulty: "hard" },
  { id: "hard_059", content: "Get someone to reveal who they would save in a life-or-death situation", difficulty: "hard" },
  { id: "hard_060", content: "Make someone let you choose and call someone from their contacts", difficulty: "hard" },
  { id: "hard_061", content: "Get everyone to stand in order of who they think is most attractive", difficulty: "hard" },
  { id: "hard_062", content: "Convince someone to admit their most shameful guilty pleasure", difficulty: "hard" },
  { id: "hard_063", content: "Get someone to let you look through their browser history", difficulty: "hard" },
  { id: "hard_064", content: "Make everyone form pairs and stare into each other's eyes for 1 minute", difficulty: "hard" },
  { id: "hard_065", content: "Get someone to reveal something illegal they've done", difficulty: "hard" },
  { id: "hard_066", content: "Convince someone to let you go through their wallet/purse", difficulty: "hard" },
  { id: "hard_067", content: "Get everyone to rank each other from favorite to least favorite (out loud)", difficulty: "hard" },
  { id: "hard_068", content: "Make someone admit who they gossip about most", difficulty: "hard" },
  { id: "hard_069", content: "Get someone to give you their house key temporarily", difficulty: "hard" },
  { id: "hard_070", content: "Convince everyone to sit in a meditation pose for 3 minutes in silence", difficulty: "hard" },
  { id: "hard_071", content: "Get someone to reveal their biggest fear about the future", difficulty: "hard" },
  { id: "hard_072", content: "Make someone let you choose their next meal", difficulty: "hard" },
  { id: "hard_073", content: "Get everyone to confess something they're ashamed of", difficulty: "hard" },
  { id: "hard_074", content: "Convince someone to admit who they think about when alone", difficulty: "hard" },
  { id: "hard_075", content: "Get someone to let you rearrange their appearance (hair, clothes, etc.)", difficulty: "hard" },
  { id: "hard_076", content: "Make everyone vote on who is the most and least trustworthy person", difficulty: "hard" },
  { id: "hard_077", content: "Get someone to reveal their deepest childhood trauma", difficulty: "hard" },
  { id: "hard_078", content: "Convince someone to let you make a decision about their life", difficulty: "hard" },
  { id: "hard_079", content: "Get everyone to admit their biggest weakness or flaw", difficulty: "hard" },
  { id: "hard_080", content: "Make someone let you delete one app from their phone", difficulty: "hard" },
  { id: "hard_081", content: "Get everyone to reveal who they trust least in the room", difficulty: "hard" },
  { id: "hard_082", content: "Convince someone to admit something that would ruin their reputation", difficulty: "hard" },
  { id: "hard_083", content: "Get someone to let you have access to their social media for 5 minutes", difficulty: "hard" },
  { id: "hard_084", content: "Make everyone share their most private thought right now", difficulty: "hard" },
  { id: "hard_085", content: "Get someone to reveal who they would betray for money", difficulty: "hard" },
  { id: "hard_086", content: "Convince someone to let you make their next important decision", difficulty: "hard" },
  { id: "hard_087", content: "Get everyone to admit something they've lied about to their best friend", difficulty: "hard" },
  { id: "hard_088", content: "Make someone let you read their diary or private messages", difficulty: "hard" },
  { id: "hard_089", content: "Get everyone to vote on who they would eliminate from their life", difficulty: "hard" },
  { id: "hard_090", content: "Convince someone to reveal their biggest dating dealbreaker", difficulty: "hard" },
  { id: "hard_091", content: "Get someone to let you make an important phone call for them", difficulty: "hard" },
  { id: "hard_092", content: "Make everyone share something they've never admitted to themselves", difficulty: "hard" },
  { id: "hard_093", content: "Get someone to reveal who they would choose over their family", difficulty: "hard" },
  { id: "hard_094", content: "Convince someone to let you control their social media for a day", difficulty: "hard" },
  { id: "hard_095", content: "Get everyone to admit their most selfish thought or action", difficulty: "hard" },
  { id: "hard_096", content: "Make someone let you know their biggest secret about someone else", difficulty: "hard" },
  { id: "hard_097", content: "Get everyone to vote on who is most likely to betray the group", difficulty: "hard" },
  { id: "hard_098", content: "Convince someone to reveal what they would do if they had no moral constraints", difficulty: "hard" },
  { id: "hard_099", content: "Get someone to let you make a life-changing decision for them", difficulty: "hard" },
  { id: "hard_100", content: "Make everyone admit who they would sacrifice to save themselves", difficulty: "hard" }
];
function getRandomMissions(difficulty, count) {
  const missionsForDifficulty = MISSION_DATABASE.filter((mission) => mission.difficulty === difficulty);
  const shuffled = [...missionsForDifficulty].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}
function getRandomMissionsByDifficulty(playerCount, difficulty) {
  if (difficulty === "mixed") {
    const easyCount = Math.ceil(playerCount * 0.4);
    const mediumCount = Math.ceil(playerCount * 0.4);
    const hardCount = playerCount - easyCount - mediumCount;
    return [
      ...getRandomMissions("easy", easyCount),
      ...getRandomMissions("medium", mediumCount),
      ...getRandomMissions("hard", hardCount)
    ].sort(() => Math.random() - 0.5);
  }
  return getRandomMissions(difficulty, playerCount);
}

// server/routes.ts
async function registerRoutes(app2) {
  const httpServer = createServer(app2);
  const wss = new WebSocketServer({ server: httpServer, path: "/ws" });
  app2.post("/api/rooms", async (req, res) => {
    try {
      const roomData = insertRoomSchema.parse(req.body);
      const room = await storage.createRoom(roomData);
      res.json(room);
    } catch (error) {
      res.status(400).json({ message: "Invalid room data" });
    }
  });
  app2.get("/api/rooms/:code", async (req, res) => {
    try {
      const room = await storage.getRoomByCode(req.params.code);
      if (!room) {
        return res.status(404).json({ message: "Room not found" });
      }
      const players2 = await storage.getPlayersByRoom(room.id);
      console.log("GET /api/rooms/:code - players:", players2.map((p) => ({ id: p.id, name: p.name, mission: p.mission })));
      res.json({ ...room, players: players2 });
    } catch (error) {
      res.status(500).json({ message: "Error fetching room" });
    }
  });
  app2.post("/api/players", async (req, res) => {
    try {
      const playerData = insertPlayerSchema.parse(req.body);
      const player = await storage.createPlayer(playerData);
      broadcastToRoom(player.roomId, {
        type: "player_joined",
        player
      });
      res.json(player);
    } catch (error) {
      res.status(400).json({ message: "Invalid player data" });
    }
  });
  app2.get("/api/rooms/:roomId/players", async (req, res) => {
    try {
      const players2 = await storage.getPlayersByRoom(req.params.roomId);
      res.json(players2);
    } catch (error) {
      res.status(500).json({ message: "Error fetching players" });
    }
  });
  app2.post("/api/missions", async (req, res) => {
    try {
      console.log("Mission submission request:", req.body);
      const missionData = insertMissionSchema.parse(req.body);
      console.log("Parsed mission data:", missionData);
      const mission = await storage.createMission(missionData);
      console.log("Created mission:", mission);
      await storage.updatePlayerMission(mission.authorId, mission.content, false);
      console.log("Updated player mission for authorId:", mission.authorId);
      const updatedPlayer = await storage.getPlayer(mission.authorId);
      console.log("Player after mission update:", updatedPlayer);
      broadcastToRoom(mission.roomId, {
        type: "mission_submitted",
        authorId: mission.authorId
      });
      res.json(mission);
    } catch (error) {
      console.error("Mission submission error:", error);
      res.status(400).json({ message: "Invalid mission data" });
    }
  });
  app2.post("/api/games/:roomId/start", async (req, res) => {
    try {
      const players2 = await storage.getPlayersByRoom(req.params.roomId);
      const room = await storage.getRoom(req.params.roomId);
      if (!room) {
        return res.status(404).json({ message: "Room not found" });
      }
      if (players2.length < 2) {
        return res.status(400).json({ message: "Need at least 2 players to start the game" });
      }
      const difficulty = room.settings?.difficulty || "mixed";
      const generatedMissions = getRandomMissionsByDifficulty(players2.length, difficulty);
      const shuffledPlayers = [...players2].sort(() => Math.random() - 0.5);
      for (let i = 0; i < players2.length; i++) {
        const mission = generatedMissions[i];
        const player = shuffledPlayers[i];
        await storage.updatePlayerMission(player.id, mission.content);
      }
      await storage.updateRoomStatus(req.params.roomId, "playing");
      broadcastToRoom(req.params.roomId, {
        type: "game_started",
        gameState: await storage.getGameState(req.params.roomId)
      });
      startGameTimer(req.params.roomId);
      res.json({ message: "Game started successfully" });
    } catch (error) {
      console.error("Error starting game:", error);
      res.status(500).json({ message: "Error starting game" });
    }
  });
  app2.post("/api/accusations", async (req, res) => {
    try {
      const accusationData = insertAccusationSchema.parse(req.body);
      const accusation = await storage.createAccusation(accusationData);
      const accusedPlayer = await storage.getPlayer(accusation.accusedId);
      const isCorrect = accusedPlayer?.mission?.toLowerCase().includes(accusation.guess.toLowerCase()) || false;
      await storage.updateAccusationResult(accusation.id, isCorrect);
      if (isCorrect) {
        await storage.updatePlayerStatus(accusation.accusedId, false);
        broadcastToRoom(accusation.roomId, {
          type: "player_eliminated",
          playerId: accusation.accusedId,
          accuserId: accusation.accuserId,
          correctMission: accusedPlayer?.mission
        });
      } else {
        const accuser = await storage.getPlayer(accusation.accuserId);
        if (accuser) {
          const newStrikes = accuser.strikes + 1;
          await storage.updatePlayerStrikes(accusation.accuserId, newStrikes);
          if (newStrikes >= 3) {
            broadcastToRoom(accusation.roomId, {
              type: "player_eliminated",
              playerId: accusation.accuserId,
              reason: "too_many_strikes"
            });
          }
        }
      }
      const gameState = await storage.getGameState(accusation.roomId);
      if (gameState.playersAlive <= 1) {
        await storage.updateRoomStatus(accusation.roomId, "finished");
        broadcastToRoom(accusation.roomId, {
          type: "game_ended",
          winners: await getWinners(accusation.roomId)
        });
      }
      res.json({ isCorrect, gameState });
    } catch (error) {
      res.status(400).json({ message: "Invalid accusation data" });
    }
  });
  app2.get("/api/games/:roomId/state", async (req, res) => {
    try {
      const gameState = await storage.getGameState(req.params.roomId);
      res.json(gameState);
    } catch (error) {
      res.status(500).json({ message: "Error fetching game state" });
    }
  });
  wss.on("connection", (ws, req) => {
    console.log("New WebSocket connection");
    ws.on("message", async (message) => {
      try {
        const data = JSON.parse(message.toString());
        switch (data.type) {
          case "join_room":
            ws.playerId = data.playerId;
            ws.roomId = data.roomId;
            const gameState = await storage.getGameState(data.roomId);
            const players2 = await storage.getPlayersByRoom(data.roomId);
            ws.send(JSON.stringify({
              type: "room_state",
              gameState,
              players: players2
            }));
            break;
          case "leave_room":
            ws.playerId = void 0;
            ws.roomId = void 0;
            break;
        }
      } catch (error) {
        console.error("WebSocket message error:", error);
      }
    });
    ws.on("close", () => {
      console.log("WebSocket connection closed");
    });
  });
  function broadcastToRoom(roomId, message) {
    wss.clients.forEach((client) => {
      if (client.roomId === roomId && client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify(message));
      }
    });
  }
  function startGameTimer(roomId) {
    let timeRemaining = 600;
    const timer = setInterval(async () => {
      timeRemaining--;
      if (timeRemaining <= 0) {
        clearInterval(timer);
        await storage.updateRoomStatus(roomId, "finished");
        broadcastToRoom(roomId, {
          type: "game_ended",
          reason: "time_up",
          winners: await getWinners(roomId)
        });
        return;
      }
      if (timeRemaining % 30 === 0) {
        broadcastToRoom(roomId, {
          type: "time_update",
          timeRemaining
        });
      }
    }, 1e3);
  }
  async function getWinners(roomId) {
    const players2 = await storage.getPlayersByRoom(roomId);
    return players2.filter((p) => p.isAlive);
  }
  return httpServer;
}

// server/vite.ts
import express from "express";
import fs from "fs";
import path2 from "path";
import { createServer as createViteServer, createLogger } from "vite";

// vite.config.ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import runtimeErrorOverlay from "@replit/vite-plugin-runtime-error-modal";
var vite_config_default = defineConfig({
  plugins: [
    react(),
    runtimeErrorOverlay(),
    ...process.env.NODE_ENV !== "production" && process.env.REPL_ID !== void 0 ? [
      await import("@replit/vite-plugin-cartographer").then(
        (m) => m.cartographer()
      ),
      await import("@replit/vite-plugin-dev-banner").then(
        (m) => m.devBanner()
      )
    ] : []
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets")
    }
  },
  root: path.resolve(import.meta.dirname, "client"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
    allowedHosts: ["*"],
    fs: {
      strict: true,
      deny: ["**/.*"]
    }
  }
});

// server/vite.ts
import { nanoid } from "nanoid";
var viteLogger = createLogger();
function log(message, source = "express") {
  const formattedTime = (/* @__PURE__ */ new Date()).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true
  });
  console.log(`${formattedTime} [${source}] ${message}`);
}
async function setupVite(app2, server) {
  const serverOptions = {
    middlewareMode: true,
    hmr: false,
    // Disable HMR to avoid WebSocket issues in Replit proxy
    allowedHosts: true,
    watch: {
      usePolling: true
      // Use polling instead of native file watching
    }
  };
  const vite = await createViteServer({
    ...vite_config_default,
    configFile: false,
    customLogger: {
      ...viteLogger,
      error: (msg, options) => {
        viteLogger.error(msg, options);
        process.exit(1);
      }
    },
    server: serverOptions,
    appType: "custom",
    define: {
      __VITE_IS_MODERN__: true,
      "process.env.NODE_ENV": '"development"'
    }
  });
  app2.use(vite.middlewares);
  app2.use("*", async (req, res, next) => {
    const url = req.originalUrl;
    try {
      const clientTemplate = path2.resolve(
        import.meta.dirname,
        "..",
        "client",
        "index.html"
      );
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${nanoid()}"`
      );
      const page = await vite.transformIndexHtml(url, template);
      res.status(200).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e);
      next(e);
    }
  });
}
function serveStatic(app2) {
  const distPath = path2.resolve(import.meta.dirname, "public");
  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`
    );
  }
  app2.use(express.static(distPath));
  app2.use("*", (_req, res) => {
    res.sendFile(path2.resolve(distPath, "index.html"));
  });
}

// server/index.ts
var app = express2();
app.use(express2.json());
app.use(express2.urlencoded({ extended: false }));
app.use((req, res, next) => {
  const start = Date.now();
  const path3 = req.path;
  let capturedJsonResponse = void 0;
  const originalResJson = res.json;
  res.json = function(bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };
  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path3.startsWith("/api")) {
      let logLine = `${req.method} ${path3} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }
      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "\u2026";
      }
      log(logLine);
    }
  });
  next();
});
(async () => {
  const server = await registerRoutes(app);
  app.use((err, _req, res, _next) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";
    res.status(status).json({ message });
    throw err;
  });
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }
  const port = parseInt(process.env.PORT || "5000", 10);
  server.listen({
    port,
    host: "0.0.0.0",
    reusePort: true
  }, () => {
    log(`serving on port ${port}`);
  });
})();
