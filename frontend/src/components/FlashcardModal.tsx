import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FlipHorizontal,
  Lightbulb,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import api from '../services/api';

export interface FlashcardItem {
  index: number;
  front: string;
  back: string;
  hint?: string;
  key_formula_or_code?: string;
  tag?: string;
  confidence: string;
}

export interface FlashcardDeckState {
  deckId: number;
  unitTitle: string;
  cacheHit: boolean;
  cards: FlashcardItem[];
}

interface FlashcardModalProps {
  deck: FlashcardDeckState | null;
  onClose: () => void;
  onDeckChange: (nextDeck: FlashcardDeckState) => void;
}

export const FlashcardModal: React.FC<FlashcardModalProps> = ({ deck, onClose, onDeckChange }) => {
  const [activeIndices, setActiveIndices] = useState<number[]>([]);
  const [pos, setPos] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [sessionComplete, setSessionComplete] = useState(false);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [rateError, setRateError] = useState<string | null>(null);

  // Reset navigation state when a newly opened deck arrives
  useEffect(() => {
    if (!deck) return;
    setActiveIndices(deck.cards.map((_, i) => i));
    setPos(0);
    setFlipped(false);
    setShowHint(false);
    setSessionComplete(false);
    setRateError(null);
  }, [deck?.deckId, deck?.unitTitle]);

  // Keyboard shortcuts while modal is open
  useEffect(() => {
    if (!deck) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (sessionComplete) return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === 'ArrowLeft') {
        setPos((p) => {
          if (p > 0) {
            setFlipped(false);
            setShowHint(false);
            return p - 1;
          }
          return p;
        });
      } else if (e.key === 'ArrowRight') {
        setPos((p) => {
          if (p < activeIndices.length - 1) {
            setFlipped(false);
            setShowHint(false);
            return p + 1;
          }
          return p;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deck, sessionComplete, activeIndices.length, onClose]);

  if (!deck) return null;

  const cards = deck.cards || [];
  if (cards.length === 0) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl text-center">
          <h3 className="text-base font-bold text-[#0B1F3A]">{deck.unitTitle}</h3>
          <p className="text-xs text-slate-600">No flashcards were returned for this phase yet. Try closing and reopening.</p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  const safeIndices = activeIndices.length > 0 ? activeIndices : cards.map((_, i) => i);
  const currentCardArrayIdx = safeIndices[Math.min(pos, safeIndices.length - 1)] ?? 0;
  const card = cards[currentCardArrayIdx];

  const masteredCount = cards.filter((c) => c.confidence === 'easy').length;
  const okayCount = cards.filter((c) => c.confidence === 'medium').length;
  const hardCount = cards.filter((c) => c.confidence === 'hard').length;
  const reviewNeededIndices = cards
    .map((c, idx) => (c.confidence !== 'easy' ? idx : -1))
    .filter((idx) => idx >= 0);

  const goToPosition = (nextPos: number) => {
    setPos(Math.max(0, Math.min(nextPos, safeIndices.length - 1)));
    setFlipped(false);
    setShowHint(false);
    setSessionComplete(false);
  };

  const handleRate = async (confidence: 'easy' | 'medium' | 'hard') => {
    if (!card || ratingBusy) return;
    setRatingBusy(true);
    setRateError(null);
    try {
      await api.post(`/student/flashcards/${deck.deckId}/rate`, {
        card_index: card.index,
        confidence,
      });
      const nextCards = cards.map((c, idx) =>
        idx === currentCardArrayIdx ? { ...c, confidence } : c
      );
      onDeckChange({ ...deck, cards: nextCards });
      setFlipped(false);
      setShowHint(false);
      if (pos < safeIndices.length - 1) {
        setPos(pos + 1);
      } else {
        setSessionComplete(true);
      }
    } catch (err: any) {
      setRateError(err?.response?.data?.detail || 'Could not save rating. Please try again.');
    } finally {
      setRatingBusy(false);
    }
  };

  const startFullDeck = () => {
    setActiveIndices(cards.map((_, i) => i));
    setPos(0);
    setFlipped(false);
    setShowHint(false);
    setSessionComplete(false);
  };

  const startNeedsReviewDeck = () => {
    if (reviewNeededIndices.length === 0) {
      startFullDeck();
      return;
    }
    setActiveIndices(reviewNeededIndices);
    setPos(0);
    setFlipped(false);
    setShowHint(false);
    setSessionComplete(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <div className="text-[11px] font-bold uppercase text-[#0F766E] flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              Active Recall Flashcards {deck.cacheHit ? '• Instant Cohort Deck' : '• Freshly Built'}
            </div>
            <h3 className="text-base font-extrabold text-[#0B1F3A] mt-0.5">{deck.unitTitle}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition"
            aria-label="Close flashcards"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Deck Stepper Dots */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {safeIndices.map((cardIdx, stepIdx) => {
              const conf = cards[cardIdx]?.confidence;
              const isCurrent = !sessionComplete && stepIdx === pos;
              const pillCls =
                conf === 'easy'
                  ? 'bg-emerald-500 text-white border-emerald-600'
                  : conf === 'medium'
                  ? 'bg-amber-400 text-slate-900 border-amber-500'
                  : conf === 'hard'
                  ? 'bg-rose-500 text-white border-rose-600'
                  : 'bg-slate-100 text-slate-600 border-slate-300';
              return (
                <button
                  key={cardIdx}
                  type="button"
                  onClick={() => goToPosition(stepIdx)}
                  className={`h-6 min-w-[24px] px-1.5 rounded-md text-[11px] font-bold border transition ${pillCls} ${
                    isCurrent ? 'ring-2 ring-offset-1 ring-[#0B1F3A] scale-105' : 'opacity-80 hover:opacity-100'
                  }`}
                  title={`Card ${stepIdx + 1} (${conf})`}
                >
                  {stepIdx + 1}
                </button>
              );
            })}
          </div>
          <span className="text-[11px] font-semibold text-slate-500">
            {masteredCount}/{cards.length} Mastered
          </span>
        </div>

        {rateError && (
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
            {rateError}
          </div>
        )}

        {sessionComplete ? (
          <div className="py-5 px-4 rounded-2xl bg-gradient-to-br from-teal-50 to-slate-50 border border-teal-200 text-center space-y-4">
            <div className="h-12 w-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h4 className="text-lg font-extrabold text-[#0B1F3A]">Practice Round Complete!</h4>
              <p className="text-xs text-slate-600 mt-1">
                Progress saved across all {cards.length} flashcards in this deck.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="text-lg font-extrabold text-emerald-700">{masteredCount}</div>
                <div className="text-[11px] font-semibold text-emerald-800">Mastered</div>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                <div className="text-lg font-extrabold text-amber-700">{okayCount}</div>
                <div className="text-[11px] font-semibold text-amber-800">Okay</div>
              </div>
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
                <div className="text-lg font-extrabold text-rose-700">{hardCount}</div>
                <div className="text-[11px] font-semibold text-rose-800">Review Again</div>
              </div>
            </div>

            <div className="flex flex-wrap justify-center gap-2 pt-1">
              {reviewNeededIndices.length > 0 && (
                <button
                  type="button"
                  onClick={startNeedsReviewDeck}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Drill {reviewNeededIndices.length} Unmastered
                </button>
              )}
              <button
                type="button"
                onClick={startFullDeck}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0B1F3A] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Restart Deck
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#1E3A8A] text-white text-xs font-bold"
              >
                Done
              </button>
            </div>
          </div>
        ) : card ? (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                Card {pos + 1} of {safeIndices.length}
                {card.tag ? ` • ${card.tag}` : ''}
              </span>
              <span className="capitalize font-semibold text-[#0F766E]">
                Confidence: {card.confidence || 'unrated'}
              </span>
            </div>

            {/* Flip Card Surface */}
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className={`w-full text-center cursor-pointer min-h-[210px] rounded-2xl p-6 flex flex-col justify-center items-center transition-all duration-200 border-2 select-none ${
                flipped
                  ? 'bg-teal-50 border-[#0F766E] text-[#0B1F3A] shadow-inner'
                  : 'bg-[#0B1F3A] border-[#0B1F3A] text-white hover:bg-[#102b52] shadow-md'
              }`}
            >
              <span className="text-[10px] font-bold uppercase tracking-wider opacity-75 mb-2 inline-flex items-center gap-1">
                <FlipHorizontal className="h-3 w-3" />
                {flipped ? 'Answer & Intuition (Click to flip back)' : 'Question (Click card to reveal answer)'}
              </span>
              <p className="text-sm sm:text-base font-semibold leading-relaxed">
                {flipped ? card.back : card.front}
              </p>
              {flipped && card.key_formula_or_code && (
                <pre className="mt-3 p-2.5 rounded-lg bg-slate-900 text-teal-300 text-[11px] font-mono text-left w-full overflow-x-auto">
                  {card.key_formula_or_code}
                </pre>
              )}
            </button>

            {/* Quick Controls Row: Hint & Explicit Flip */}
            <div className="flex items-center justify-between">
              <div>
                {!flipped && card.hint ? (
                  <button
                    type="button"
                    onClick={() => setShowHint((h) => !h)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline"
                  >
                    <Lightbulb className="h-3.5 w-3.5" /> {showHint ? 'Hide Hint' : 'Show Hint'}
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-400">Tip: Press Space to flip</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-[#0B1F3A] transition"
              >
                <FlipHorizontal className="h-3.5 w-3.5" />
                {flipped ? 'Show Prompt' : 'Reveal Answer'}
              </button>
            </div>

            {!flipped && showHint && card.hint && (
              <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                <strong>Hint:</strong> {card.hint}
              </p>
            )}

            {/* Navigation & Confidence Rating */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={pos === 0 || ratingBusy}
                onClick={() => goToPosition(pos - 1)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 hover:bg-slate-50"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={ratingBusy}
                  onClick={() => handleRate('hard')}
                  className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold disabled:opacity-50"
                >
                  {ratingBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin inline" /> : 'Review Again'}
                </button>
                <button
                  type="button"
                  disabled={ratingBusy}
                  onClick={() => handleRate('medium')}
                  className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold disabled:opacity-50"
                >
                  Okay
                </button>
                <button
                  type="button"
                  disabled={ratingBusy}
                  onClick={() => handleRate('easy')}
                  className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-teal-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  Mastered
                </button>
              </div>

              <button
                type="button"
                disabled={pos >= safeIndices.length - 1 || ratingBusy}
                onClick={() => goToPosition(pos + 1)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 hover:bg-slate-50"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
