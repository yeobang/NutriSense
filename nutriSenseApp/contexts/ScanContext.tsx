import React, { createContext, useContext, useState } from 'react';
import type { OCRNormalizedIngredient } from '@/lib/backend-api';

export interface FrontScan {
  imageUri: string;
  productName: string;
}

export interface CandidateIngredient extends OCRNormalizedIngredient {
  id: string;
  quantityText: string;
}

export interface PendingCandidate {
  productName: string;
  notes: string;
  ocrSessionId: string;
  ingredients: CandidateIngredient[];
}

interface ScanContextValue {
  frontScan: FrontScan | null;
  setFrontScan: (data: FrontScan | null) => void;
  pendingCandidate: PendingCandidate | null;
  setPendingCandidate: (candidate: PendingCandidate | null) => void;
}

const ScanContext = createContext<ScanContextValue | null>(null);

export function ScanContextProvider({ children }: { children: React.ReactNode }) {
  const [frontScan, setFrontScan] = useState<FrontScan | null>(null);
  const [pendingCandidate, setPendingCandidate] = useState<PendingCandidate | null>(null);
  return (
    <ScanContext.Provider value={{ frontScan, setFrontScan, pendingCandidate, setPendingCandidate }}>
      {children}
    </ScanContext.Provider>
  );
}

export function useScanContext() {
  const ctx = useContext(ScanContext);
  if (!ctx) {
    throw new Error('useScanContext must be used within ScanContextProvider');
  }
  return ctx;
}
