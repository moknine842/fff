import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Link, useLocation } from "wouter";
import { ArrowLeft, Users, Plus, Minus } from "lucide-react";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { getMultipleMissionsForLocalMode } from "@shared/missions";

export default function LocalSetup() {
  const [playerCount, setPlayerCount] = useState(4);
  const [gameTimer, setGameTimer] = useState("10");
  const [difficulty, setDifficulty] = useState("medium");
  const [players, setPlayers] = useState<string[]>(Array(4).fill(""));
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const addPlayer = () => {
    if (playerCount < 10) {
      setPlayerCount(prev => prev + 1);
      setPlayers(prev => [...prev, ""]);
    }
  };

  const removePlayer = () => {
    if (playerCount > 4) {
      setPlayerCount(prev => prev - 1);
      setPlayers(prev => prev.slice(0, -1));
    }
  };

  const updatePlayerName = (index: number, name: string) => {
    setPlayers(prev => {
      const updated = [...prev];
      updated[index] = name;
      return updated;
    });
  };

  const isReady = players.slice(0, playerCount).every(name => name.trim().length > 0);

  const createLocalGameMutation = useMutation({
    mutationFn: async () => {
      // Create the first player (host) first to get their actual ID
      const hostPlayerResponse = await apiRequest("POST", "/api/players", {
        name: players[0].trim(),
        roomId: "temp", // Temporary, will be updated after room creation
        isHost: true,
      });
      const hostPlayer = await hostPlayerResponse.json();
      
      // Store host player as current player
      localStorage.setItem("currentPlayerId", hostPlayer.id);
      
      // Create room with the actual host player ID
      const roomResponse = await apiRequest("POST", "/api/rooms", {
        name: `Local Game - ${players[0]?.trim() || 'Players'}`,
        hostId: hostPlayer.id, // Use actual host player ID
        maxPlayers: playerCount,
        gameTimer: parseInt(gameTimer) * 60, // Convert minutes to seconds
        settings: {
          difficulty: difficulty,
          missionPack: "default"
        }
      });
      const room = await roomResponse.json();
      
      // Update host player's roomId
      await apiRequest("PUT", `/api/players/${hostPlayer.id}/room`, {
        roomId: room.id
      });
      
      // Create remaining players
      const remainingPlayerPromises = players.slice(1, playerCount).map(async (name) => {
        const playerResponse = await apiRequest("POST", "/api/players", {
          name: name.trim(),
          roomId: room.id,
          isHost: false,
        });
        return await playerResponse.json();
      });
      
      const remainingPlayers = await Promise.all(remainingPlayerPromises);
      const createdPlayers = [hostPlayer, ...remainingPlayers];
      
      // For local mode, assign missions immediately
      const playerMissions = getMultipleMissionsForLocalMode(playerCount, difficulty as 'easy' | 'medium' | 'hard');
      
      // Assign missions to each player
      const missionAssignmentPromises = createdPlayers.map(async (player, index) => {
        const missions = playerMissions[index] || [];
        const missionTexts = missions.map(m => m.content);
        const missionString = JSON.stringify(missionTexts);
        
        // Update player with their assigned missions
        await apiRequest("PUT", `/api/players/${player.id}/mission`, {
          mission: missionString,
          completed: false
        });
      });
      
      await Promise.all(missionAssignmentPromises);
      
      // Set room status to "playing" and start the game immediately for local mode
      await apiRequest("POST", `/api/games/${room.id}/start`);
      
      return room;
    },
    onSuccess: (room) => {
      toast({
        title: "Local Game Created!",
        description: "Missions assigned! Ready to play.",
      });
      setLocation(`/room/${room.code}`);
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to create local game. Please try again.",
        variant: "destructive",
      });
    },
  });

  const handleStartGame = () => {
    createLocalGameMutation.mutate();
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8 max-w-2xl">
        {/* Header with Back Button */}
        <div className="flex items-center mb-8">
          <Link href="/">
            <Button
              variant="outline"
              size="icon"
              className="mr-4"
              data-testid="button-back"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <h2 className="text-3xl font-bold text-foreground" data-testid="title-local-setup">
            Local Mode Setup
          </h2>
        </div>

        <div className="space-y-6">
          {/* Game Settings */}
          <Card className="bg-card border-border">
            <CardContent className="p-6">
              <h3 className="text-xl font-semibold text-foreground mb-4">Game Settings</h3>
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <Label htmlFor="timer" className="text-muted-foreground">Game Timer</Label>
                  <Select value={gameTimer} onValueChange={setGameTimer}>
                    <SelectTrigger id="timer" data-testid="select-timer">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="5">5 minutes</SelectItem>
                      <SelectItem value="10">10 minutes</SelectItem>
                      <SelectItem value="15">15 minutes</SelectItem>
                      <SelectItem value="20">20 minutes</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-muted-foreground">Players</Label>
                  <div className="flex items-center space-x-2">
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={removePlayer}
                      disabled={playerCount <= 4}
                      data-testid="button-remove-player"
                    >
                      <Minus className="h-4 w-4" />
                    </Button>
                    <span className="text-foreground font-semibold w-8 text-center" data-testid="text-player-count">
                      {playerCount}
                    </span>
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={addPlayer}
                      disabled={playerCount >= 10}
                      data-testid="button-add-player"
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                <div>
                  <Label htmlFor="difficulty" className="text-muted-foreground">Difficulty</Label>
                  <Select value={difficulty} onValueChange={setDifficulty}>
                    <SelectTrigger id="difficulty" data-testid="select-difficulty">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="easy">Easy</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="hard">Hard</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Player Names */}
          <Card className="bg-card border-border">
            <CardContent className="p-6">
              <h3 className="text-xl font-semibold text-foreground mb-4 flex items-center">
                <Users className="mr-2" />
                Player Names
              </h3>
              <div className="grid grid-cols-2 gap-3">
                {players.slice(0, playerCount).map((name, index) => (
                  <div key={index}>
                    <Label htmlFor={`player-${index}`} className="text-muted-foreground text-sm">
                      Player {index + 1}
                    </Label>
                    <Input
                      id={`player-${index}`}
                      value={name}
                      onChange={(e) => updatePlayerName(index, e.target.value)}
                      placeholder={`Player ${index + 1} name`}
                      className="bg-muted border-border"
                      data-testid={`input-player-${index}`}
                    />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Mission Input Instructions */}
          <Card className="bg-gradient-to-br from-primary/20 to-secondary/20 border-primary/30">
            <CardContent className="p-6">
              <h3 className="text-lg font-semibold text-foreground mb-3">How Local Mode Works</h3>
              <ul className="text-muted-foreground space-y-2 text-sm">
                <li>• Missions are automatically assigned from our mission database</li>
                <li>• Difficulty determines mission count: Easy = 3, Medium = 2, Hard = 1 per player</li>
                <li>• Complete your missions without being caught!</li>
                <li>• Earn points for completing missions and correctly guessing others' missions</li>
              </ul>
            </CardContent>
          </Card>

          {/* Start Button */}
          <Button
            size="lg"
            className="w-full bg-primary hover:bg-primary/80 text-primary-foreground"
            disabled={!isReady || createLocalGameMutation.isPending}
            onClick={handleStartGame}
            data-testid="button-start-local-game"
          >
            {createLocalGameMutation.isPending ? "Creating Game..." : "Start Mission Input"}
          </Button>
        </div>
      </div>
    </div>
  );
}
