-- Migration: Add extra fields to profiles table for agents
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS alternate_mobile TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS present_address TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS permanent_address TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS aadhaar_number TEXT;
