-- ═══════════════════════════════════════════════════════════════
-- AUDIT FIXES & PREMIUM FEATURES — 10/06/2026
-- ═══════════════════════════════════════════════════════════════

-- 1. FIX RACE CONDITION (Missione A-1)
-- Impedisce prenotazioni duplicate sullo stesso slot (Barbiere + Data + Ora)
-- Il vincolo è attivo solo per prenotazioni non cancellate.
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_booking_slot 
ON public.bookings (barber, date, time) 
WHERE (status != 'cancelled');

-- 2. NOTE TECNICHE PERSISTENTI (Missione B)
-- Aggiunta campi per la memoria storica del cliente (Premium Experience)
ALTER TABLE public.profiles 
ADD COLUMN IF NOT EXISTS technical_notes TEXT DEFAULT '',
ADD COLUMN IF NOT EXISTS allergies TEXT DEFAULT '';

-- 3. AUDIT LOG BASIC (Missione B)
-- Tracciabilità minima su chi ha creato la prenotazione (app, ai, manuale, walkin)
-- Nota: La colonna 'source' potrebbe già esistere in alcune versioni, usiamo un blocco DO per sicurezza.
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='bookings' AND COLUMN_NAME='source') THEN
        ALTER TABLE public.bookings ADD COLUMN source TEXT DEFAULT 'app';
    END IF;
END $$;

-- 4. INDICI PER PERFORMANCE (Missione A-5)
-- Velocizza la ricerca dei clienti in rubrica per nome/telefono
CREATE INDEX IF NOT EXISTS idx_profiles_name_search ON public.profiles (name);
CREATE INDEX IF NOT EXISTS idx_profiles_phone_search ON public.profiles (phone);
