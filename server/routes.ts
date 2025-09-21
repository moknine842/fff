import type { Express } from "express";
import { createServer, type Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { storage } from "./storage";
import { insertRoomSchema, insertPlayerSchema, insertMissionSchema, insertAccusationSchema } from "@shared/schema";
import { getRandomMissionsByDifficulty } from "@shared/missions";

interface ExtendedWebSocket extends WebSocket {
  playerId?: string;
  roomId?: string;
}

export async function registerRoutes(app: Express): Promise<Server> {
  const httpServer = createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  // Room management
  app.post("/api/rooms", async (req, res) => {
    try {
      const roomData = insertRoomSchema.parse(req.body);
      const room = await storage.createRoom(roomData);
      res.json(room);
    } catch (error) {
      res.status(400).json({ message: "Invalid room data" });
    }
  });

  app.get("/api/rooms/:code", async (req, res) => {
    try {
      const room = await storage.getRoomByCode(req.params.code);
      if (!room) {
        return res.status(404).json({ message: "Room not found" });
      }
      const players = await storage.getPlayersByRoom(room.id);
      console.log("GET /api/rooms/:code - players:", players.map(p => ({ id: p.id, name: p.name, mission: p.mission })));
      res.json({ ...room, players });
    } catch (error) {
      res.status(500).json({ message: "Error fetching room" });
    }
  });

  // Player management
  app.post("/api/players", async (req, res) => {
    try {
      const playerData = insertPlayerSchema.parse(req.body);
      const player = await storage.createPlayer(playerData);
      
      // Notify other players in the room
      broadcastToRoom(player.roomId, {
        type: "player_joined",
        player,
      });
      
      res.json(player);
    } catch (error) {
      res.status(400).json({ message: "Invalid player data" });
    }
  });

  app.get("/api/rooms/:roomId/players", async (req, res) => {
    try {
      const players = await storage.getPlayersByRoom(req.params.roomId);
      res.json(players);
    } catch (error) {
      res.status(500).json({ message: "Error fetching players" });
    }
  });

  // Update player mission (for local mode)
  app.put("/api/players/:playerId/mission", async (req, res) => {
    try {
      const { mission, completed } = req.body;
      await storage.updatePlayerMission(req.params.playerId, mission, completed);
      res.json({ message: "Mission updated successfully" });
    } catch (error) {
      res.status(500).json({ message: "Error updating player mission" });
    }
  });

  // Update player roomId (for local mode setup)
  app.put("/api/players/:playerId/room", async (req, res) => {
    try {
      const { roomId } = req.body;
      await storage.updatePlayerRoom(req.params.playerId, roomId);
      res.json({ message: "Player room updated successfully" });
    } catch (error) {
      res.status(500).json({ message: "Error updating player room" });
    }
  });

  // Complete mission and award points
  app.put("/api/players/:playerId/complete-mission", async (req, res) => {
    try {
      const { missionIndex } = req.body;
      const player = await storage.getPlayer(req.params.playerId);
      
      if (!player) {
        return res.status(404).json({ message: "Player not found" });
      }

      // Award 5 points for mission completion
      const newPoints = player.points + 5;
      await storage.updatePlayerPoints(req.params.playerId, newPoints);
      
      // Broadcast mission completion to room
      broadcastToRoom(player.roomId, {
        type: "mission_completed",
        playerId: req.params.playerId,
        playerName: player.name,
        pointsAwarded: 5,
        totalPoints: newPoints,
      });

      res.json({ message: "Mission completed, points awarded", points: newPoints });
    } catch (error) {
      res.status(500).json({ message: "Error completing mission" });
    }
  });

  // Mission management
  app.post("/api/missions", async (req, res) => {
    try {
      console.log("Mission submission request:", req.body);
      const missionData = insertMissionSchema.parse(req.body);
      console.log("Parsed mission data:", missionData);
      
      const mission = await storage.createMission(missionData);
      console.log("Created mission:", mission);
      
      // Update the player to indicate they've submitted a mission
      await storage.updatePlayerMission(mission.authorId, mission.content, false);
      console.log("Updated player mission for authorId:", mission.authorId);
      
      // Verify the player was updated
      const updatedPlayer = await storage.getPlayer(mission.authorId);
      console.log("Player after mission update:", updatedPlayer);
      
      // Notify room that a mission was submitted
      broadcastToRoom(mission.roomId, {
        type: "mission_submitted",
        authorId: mission.authorId,
      });
      
      res.json(mission);
    } catch (error) {
      console.error("Mission submission error:", error);
      res.status(400).json({ message: "Invalid mission data" });
    }
  });

  app.post("/api/games/:roomId/start", async (req, res) => {
    try {
      const players = await storage.getPlayersByRoom(req.params.roomId);
      const room = await storage.getRoom(req.params.roomId);
      
      if (!room) {
        return res.status(404).json({ message: "Room not found" });
      }

      if (players.length < 2) {
        return res.status(400).json({ message: "Need at least 2 players to start the game" });
      }

      // Check if missions are already assigned (local mode guard)
      const playersWithMissions = players.filter(p => p.mission && p.mission.trim() !== '');
      const isMissionsAlreadyAssigned = playersWithMissions.length === players.length;
      
      if (!isMissionsAlreadyAssigned) {
        // Only assign missions if they haven't been assigned yet (online mode)
        const difficulty = (room.settings?.difficulty as 'easy' | 'medium' | 'hard' | 'mixed') || 'mixed';
        
        // Generate random missions for all players
        const generatedMissions = getRandomMissionsByDifficulty(players.length, difficulty);
        
        // Randomly assign generated missions to players
        const shuffledPlayers = [...players].sort(() => Math.random() - 0.5);

        for (let i = 0; i < players.length; i++) {
          const mission = generatedMissions[i];
          const player = shuffledPlayers[i];
          
          // Assign the generated mission to the player
          await storage.updatePlayerMission(player.id, mission.content);
        }
      }

      // Update room status
      await storage.updateRoomStatus(req.params.roomId, "playing");

      // Start game timer and notify all players
      broadcastToRoom(req.params.roomId, {
        type: "game_started",
        gameState: await storage.getGameState(req.params.roomId),
      });

      startGameTimer(req.params.roomId);

      res.json({ message: "Game started successfully" });
    } catch (error) {
      console.error("Error starting game:", error);
      res.status(500).json({ message: "Error starting game" });
    }
  });

  // Accusations
  app.post("/api/accusations", async (req, res) => {
    try {
      const accusationData = insertAccusationSchema.parse(req.body);
      const accusation = await storage.createAccusation(accusationData);
      
      // Get the accused player's actual mission and handle both single and array missions
      const accusedPlayer = await storage.getPlayer(accusation.accusedId);
      let isCorrect = false;
      
      if (accusedPlayer?.mission) {
        try {
          // Try to parse as JSON array (local mode)
          const missions = JSON.parse(accusedPlayer.mission);
          if (Array.isArray(missions)) {
            // Check if guess matches any mission in the array
            isCorrect = missions.some(mission => 
              mission.toLowerCase().includes(accusation.guess.toLowerCase())
            );
          } else {
            // Fallback to single mission check
            isCorrect = accusedPlayer.mission.toLowerCase().includes(accusation.guess.toLowerCase());
          }
        } catch {
          // If not valid JSON, treat as single mission string (online mode)
          isCorrect = accusedPlayer.mission.toLowerCase().includes(accusation.guess.toLowerCase());
        }
      }
      
      await storage.updateAccusationResult(accusation.id, isCorrect);

      if (isCorrect) {
        // Award points to the accuser for correct guess
        const accuser = await storage.getPlayer(accusation.accuserId);
        if (accuser) {
          await storage.updatePlayerPoints(accusation.accuserId, accuser.points + 10);
        }
        
        // Eliminate the accused player
        await storage.updatePlayerStatus(accusation.accusedId, false);
        
        broadcastToRoom(accusation.roomId, {
          type: "player_eliminated",
          playerId: accusation.accusedId,
          accuserId: accusation.accuserId,
          correctMission: accusedPlayer?.mission,
        });
      } else {
        // Add strike to accuser
        const accuser = await storage.getPlayer(accusation.accuserId);
        if (accuser) {
          const newStrikes = accuser.strikes + 1;
          await storage.updatePlayerStrikes(accusation.accuserId, newStrikes);
          
          if (newStrikes >= 3) {
            broadcastToRoom(accusation.roomId, {
              type: "player_eliminated",
              playerId: accusation.accuserId,
              reason: "too_many_strikes",
            });
          }
        }
      }

      // Check win condition
      const gameState = await storage.getGameState(accusation.roomId);
      if (gameState.playersAlive <= 1) {
        await storage.updateRoomStatus(accusation.roomId, "finished");
        broadcastToRoom(accusation.roomId, {
          type: "game_ended",
          winners: await getWinners(accusation.roomId),
        });
      }

      res.json({ isCorrect, gameState });
    } catch (error) {
      res.status(400).json({ message: "Invalid accusation data" });
    }
  });

  // Game state
  app.get("/api/games/:roomId/state", async (req, res) => {
    try {
      const gameState = await storage.getGameState(req.params.roomId);
      res.json(gameState);
    } catch (error) {
      res.status(500).json({ message: "Error fetching game state" });
    }
  });

  // WebSocket connection handling
  wss.on('connection', (ws: ExtendedWebSocket, req) => {
    console.log('New WebSocket connection');

    ws.on('message', async (message) => {
      try {
        const data = JSON.parse(message.toString());
        
        switch (data.type) {
          case 'join_room':
            ws.playerId = data.playerId;
            ws.roomId = data.roomId;
            
            // Send current game state
            const gameState = await storage.getGameState(data.roomId);
            const players = await storage.getPlayersByRoom(data.roomId);
            
            ws.send(JSON.stringify({
              type: 'room_state',
              gameState,
              players,
            }));
            break;

          case 'leave_room':
            ws.playerId = undefined;
            ws.roomId = undefined;
            break;
        }
      } catch (error) {
        console.error('WebSocket message error:', error);
      }
    });

    ws.on('close', () => {
      console.log('WebSocket connection closed');
    });
  });

  function broadcastToRoom(roomId: string, message: any) {
    wss.clients.forEach((client: ExtendedWebSocket) => {
      if (client.roomId === roomId && client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify(message));
      }
    });
  }

  function startGameTimer(roomId: string) {
    let timeRemaining = 600; // 10 minutes
    
    const timer = setInterval(async () => {
      timeRemaining--;
      
      if (timeRemaining <= 0) {
        clearInterval(timer);
        await storage.updateRoomStatus(roomId, "finished");
        
        broadcastToRoom(roomId, {
          type: "game_ended",
          reason: "time_up",
          winners: await getWinners(roomId),
        });
        return;
      }

      // Broadcast time update every 30 seconds
      if (timeRemaining % 30 === 0) {
        broadcastToRoom(roomId, {
          type: "time_update",
          timeRemaining,
        });
      }
    }, 1000);
  }

  async function getWinners(roomId: string) {
    const players = await storage.getPlayersByRoom(roomId);
    return players.filter(p => p.isAlive);
  }

  return httpServer;
}
