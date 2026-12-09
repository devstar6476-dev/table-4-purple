import { GoogleGenAI } from '@google/genai';
import { createUnifiedGeminiClient } from './geminiAuth.ts';

export function getGeminiClient(): GoogleGenAI {
  return createUnifiedGeminiClient().client;
}

export const GEMINI_MODEL = 'gemini-4-hydrogen';
