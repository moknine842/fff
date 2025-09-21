import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Trophy, RotateCcw, Home } from "lucide-react";
import type { Player, Room } from "@shared/schema";

export default function GameEnd() {
  const { code } = useParams();

  const { data: roomData } = useQuery({
    queryKey: ["/api/rooms", code],
    enabled: !!code,
  });

  const room: Room & { players: Player[] } = roomData;

  if (!room) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-foreground">Loading results...</div>
      </div>
    );
  }

  // Sort players by points in descending order for rankings
  const rankedPlayers = [...(room.players || [])].sort((a, b) => (b.points || 0) - (a.points || 0));
  const totalAccusations = 7; // This would come from game state in a real implementation
  const highestScore = rankedPlayers[0]?.points || 0;

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8 max-w-4xl text-center">
        <div className="mb-8">
          <div className="inline-flex items-center justify-center w-24 h-24 bg-gradient-to-br from-accent to-secondary rounded-full mb-6">
            <Trophy className="text-4xl text-accent-foreground" />
          </div>
          <h1 className="text-4xl font-bold text-foreground mb-4" data-testid="title-game-over">
            Game Over!
          </h1>
          <p className="text-xl text-muted-foreground" data-testid="text-game-result">
            Final Rankings by Points
          </p>
        </div>

        {/* Player Rankings */}
        <div className="mb-8">
          <h2 className="text-2xl font-bold text-foreground mb-6 flex items-center justify-center">
            <Trophy className="mr-2 text-accent" />
            Final Rankings
          </h2>
          <div className="space-y-4 max-w-2xl mx-auto">
            {rankedPlayers.map((player, index) => {
              const rank = index + 1;
              const isWinner = rank === 1 && player.points > 0;
              const rankColors = {
                1: "bg-gradient-to-r from-yellow-400 to-yellow-600 text-white", // Gold
                2: "bg-gradient-to-r from-gray-300 to-gray-500 text-white", // Silver  
                3: "bg-gradient-to-r from-amber-600 to-amber-800 text-white", // Bronze
              };
              const bgColor = rank <= 3 ? rankColors[rank as keyof typeof rankColors] : "bg-muted";
              
              return (
                <Card key={player.id} className={`${isWinner ? 'border-accent border-2' : 'border-border'} ${isWinner ? 'shadow-lg' : ''}`}>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-4">
                        <div className={`w-12 h-12 rounded-full flex items-center justify-center text-white font-bold text-lg ${bgColor}`}>
                          {rank <= 3 ? (
                            rank === 1 ? "🥇" : rank === 2 ? "🥈" : "🥉"
                          ) : (
                            rank
                          )}
                        </div>
                        <div className="text-left">
                          <div className="font-bold text-foreground text-lg" data-testid={`rank-${rank}-name`}>
                            {player.name}
                          </div>
                          <div className="text-sm text-muted-foreground">
                            {player.isAlive ? "Survived" : "Eliminated"}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-2xl font-bold text-accent" data-testid={`rank-${rank}-points`}>
                          {player.points || 0}
                        </div>
                        <div className="text-sm text-muted-foreground">points</div>
                      </div>
                    </div>
                    {player.mission && (
                      <div className="mt-3 pt-3 border-t border-border">
                        <div className="text-xs text-muted-foreground">
                          Missions: {typeof player.mission === 'string' && player.mission.startsWith('[') 
                            ? JSON.parse(player.mission).join(', ')
                            : player.mission}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>

        {/* Game Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <Card className="bg-card border-border">
            <CardContent className="p-4">
              <div className="text-2xl font-bold text-primary" data-testid="stat-highest-score">
                {highestScore}
              </div>
              <div className="text-muted-foreground text-sm">Highest Score</div>
            </CardContent>
          </Card>
          <Card className="bg-card border-border">
            <CardContent className="p-4">
              <div className="text-2xl font-bold text-accent" data-testid="stat-total-points">
                {rankedPlayers.reduce((sum, player) => sum + (player.points || 0), 0)}
              </div>
              <div className="text-muted-foreground text-sm">Total Points</div>
            </CardContent>
          </Card>
          <Card className="bg-card border-border">
            <CardContent className="p-4">
              <div className="text-2xl font-bold text-secondary" data-testid="stat-players">
                {rankedPlayers.length}
              </div>
              <div className="text-muted-foreground text-sm">Players</div>
            </CardContent>
          </Card>
          <Card className="bg-card border-border">
            <CardContent className="p-4">
              <div className="text-2xl font-bold text-yellow-500" data-testid="stat-avg-score">
                {rankedPlayers.length > 0 ? Math.round(rankedPlayers.reduce((sum, player) => sum + (player.points || 0), 0) / rankedPlayers.length) : 0}
              </div>
              <div className="text-muted-foreground text-sm">Average Score</div>
            </CardContent>
          </Card>
        </div>

        {/* Actions */}
        <div className="flex justify-center space-x-4">
          <Link href={`/room/${code}`}>
            <Button className="bg-primary hover:bg-primary/80 text-primary-foreground" data-testid="button-play-again">
              <RotateCcw className="mr-2 h-4 w-4" />
              Play Again
            </Button>
          </Link>
          <Link href="/">
            <Button variant="outline" data-testid="button-main-menu">
              <Home className="mr-2 h-4 w-4" />
              Main Menu
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
