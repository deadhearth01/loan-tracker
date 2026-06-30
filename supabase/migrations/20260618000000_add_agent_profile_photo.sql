-- Migration: Add profile_photo_url to profiles and agents tables
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS profile_photo_url TEXT;
ALTER TABLE public.agents ADD COLUMN IF NOT EXISTS profile_photo_url TEXT;
