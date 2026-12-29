import { useState } from 'react';
import { FileUp, FlaskConical, Sparkles } from 'lucide-react';
import type { GameResult, UserPreferences } from '@arcade-chess/shared';
import type { ArchivedMatch } from '../../lib/matchArchive';
import { parsePgnOrFen } from '../../lib/pgn';
import { Dialog } from '../hud/NavOverlays';
import { ReviewReplayDialog } from './ReviewReplayDialog';

const SAMPLE_PGN = `[Event "Opera Game (1858)"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

const SAMPLE_FEN = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';

export type ImportedReviewMatch = Omit<ArchivedMatch, 'result'> & {
  result: GameResult | null;
  startFen?: string;
};

interface ImportAnalysisDialogProps {
  preferences: UserPreferences;
  onClose: () => void;
}

export function ImportAnalysisDialog({ preferences, onClose }: ImportAnalysisDialogProps) {
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState<ImportedReviewMatch | null>(null);

  function handleAnalyze(raw: string) {
    const parsed = parsePgnOrFen(raw);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setError('');
    setLoaded({
      id: `imported-${Date.now()}`,
      whiteName: parsed.data.whiteName,
      blackName: parsed.data.blackName,
      playerColor: 'w',
      mode: 'solo',
      opening: parsed.data.opening,
      eco: parsed.data.eco,
      result: parsed.data.result,
      moves: parsed.data.moves,
      startFen: parsed.data.startFen,
      finishedAt: Date.now(),
    });
  }

  if (loaded) {
    return (
      <ReviewReplayDialog
        title="Analysis Sandbox"
        match={loaded}
        preferences={preferences}
        initialPly={loaded.moves.length > 0 ? 1 : 0}
        onClose={onClose}
      />
    );
  }

  return (
    <Dialog title="Import PGN / FEN Sandbox" onClose={onClose}>
      <div className="import-sandbox">
        <p className="import-sandbox-lead">
          Paste any PGN game or FEN position to analyze it with <b>Stockfish 19</b> and explore
          What-If counter-moves on the board.
        </p>

        <textarea
          className="import-sandbox-textarea"
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (error) setError('');
          }}
          placeholder={'1. e4 e5 2. Nf3 Nc6 3. Bc4...\n\nor paste a FEN string'}
          rows={6}
          aria-label="PGN or FEN input"
        />

        {error && (
          <p className="puzzle-feedback wrong" role="alert">
            {error}
          </p>
        )}

        <div className="import-sandbox-samples">
          <button
            type="button"
            className="soft"
            onClick={() => {
              setInput(SAMPLE_PGN);
              setError('');
            }}
          >
            <Sparkles />
            Sample: Opera Game PGN
          </button>
          <button
            type="button"
            className="soft"
            onClick={() => {
              setInput(SAMPLE_FEN);
              setError('');
            }}
          >
            <FlaskConical />
            Sample: Tactical FEN
          </button>
        </div>

        <button
          type="button"
          className="primary"
          disabled={!input.trim()}
          onClick={() => handleAnalyze(input)}
        >
          <FileUp />
          Open in Stockfish Analysis Studio
        </button>
      </div>
    </Dialog>
  );
}
