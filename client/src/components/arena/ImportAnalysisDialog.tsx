import { useState } from 'react';
import { FileUp, FlaskConical } from 'lucide-react';
import type { GameResult, UserPreferences } from '@arcade-chess/shared';
import type { ArchivedMatch } from '../../lib/matchArchive';
import { parsePgnOrFen } from '../../lib/pgn';
import { Dialog } from '../hud/NavOverlays';
import { ChunkyButton } from '../ui';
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
      <div className="grid gap-3">
        <p className="m-0 text-[13.5px] leading-snug font-medium text-muted">
          Paste any PGN game or FEN position to analyze it with <b className="text-ink">Stockfish 19</b>{' '}
          and explore What-If counter-moves on the board.
        </p>

        <textarea
          className="w-full resize-y rounded-xl border-2 border-sand bg-surface-2 px-3 py-2.5 font-mono text-[12.5px] leading-snug font-semibold text-ink placeholder:text-muted focus:border-cobalt focus:bg-surface focus:outline-none"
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
          <p
            className="m-0 rounded-xl border-2 border-crimson bg-crimson-tint px-3 py-2 text-xs font-extrabold text-crimson-lip"
            role="alert"
          >
            {error}
          </p>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <ChunkyButton
            size="sm"
            variant="secondary"
            onClick={() => {
              setInput(SAMPLE_PGN);
              setError('');
            }}
          >
            Sample: Opera Game PGN
          </ChunkyButton>
          <ChunkyButton
            size="sm"
            variant="secondary"
            onClick={() => {
              setInput(SAMPLE_FEN);
              setError('');
            }}
          >
            <FlaskConical />
            Sample: Tactical FEN
          </ChunkyButton>
        </div>

        <ChunkyButton
          size="md"
          variant="primary"
          disabled={!input.trim()}
          onClick={() => handleAnalyze(input)}
          className="w-full"
        >
          <FileUp />
          Open in Stockfish Analysis Studio
        </ChunkyButton>
      </div>
    </Dialog>
  );
}
