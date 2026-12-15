import { createContext } from 'react';
import type { ModalContextValue } from '../types/provider.js';

export const ModalContext = createContext<ModalContextValue | null>(null);
