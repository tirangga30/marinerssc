'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';

export interface SystemSettingData {
  teamName: string;
  teamLogo: string;
  clubType: string;
  clubBio?: string;
  playerDefaultPhoto: string;
  loginWallpaper: string;
  adminWallpaper: string;
  playerCardBg: string;
  matchCardBg: string;
  teamStatsBg: string;
  themeMode: 'light' | 'dark';
  lightBgColor: string;
  darkBgColor: string;
  hasCustomPin?: boolean;
  isCommunityEnabled: boolean;
  showHeroOverlay: boolean;
  heroTagline: string;
  heroSubtitle: string;
  heroCtaText: string;
}

interface SystemSettingContextType extends SystemSettingData {
  loading: boolean;
  refreshSettings: () => Promise<void>;
}

const defaultSettings: SystemSettingData = {
  teamName: 'TEAM',
  teamLogo: '/defaultteam.webp',
  clubType: 'SOCCER CLUB',
  clubBio: 'Klub Sepak Bola Profesional. Berkomitmen menjunjung tinggi keunggulan, sportivitas, dan meraih kejayaan di setiap kompetisi.',
  playerDefaultPhoto: '/playertemplate.webp',
  loginWallpaper: '/NYCOMP.webp',
  adminWallpaper: '/stadium.webp',
  playerCardBg: '/bgprofil2.webp',
  matchCardBg: '/stadium.webp',
  teamStatsBg: '',
  themeMode: 'light',
  lightBgColor: '#f8fafc',
  darkBgColor: '#0a162e',
  hasCustomPin: false,
  isCommunityEnabled: true,
  showHeroOverlay: false,
  heroTagline: 'SOCCER CLUB',
  heroSubtitle: 'Lebih dari sekadar sepak bola.',
  heroCtaText: 'LIHAT TIM',
};

const SystemSettingContext = createContext<SystemSettingContextType>({
  ...defaultSettings,
  loading: false,
  refreshSettings: async () => {},
});

export function SystemSettingProvider({
  children,
  initialSettings,
}: {
  children: React.ReactNode;
  initialSettings?: Partial<SystemSettingData>;
}) {
  const [settings, setSettings] = useState<SystemSettingData>({
    ...defaultSettings,
    ...(initialSettings || {}),
  });
  const [loading, setLoading] = useState(false);

  const fetchSettings = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/admin/system-settings', {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        setSettings({
          teamName: data.teamName || defaultSettings.teamName,
          teamLogo: data.teamLogo || defaultSettings.teamLogo,
          clubType: data.clubType || defaultSettings.clubType,
          clubBio: data.clubBio || defaultSettings.clubBio,
          playerDefaultPhoto: data.playerDefaultPhoto || defaultSettings.playerDefaultPhoto,
          loginWallpaper: data.loginWallpaper || defaultSettings.loginWallpaper,
          adminWallpaper: data.adminWallpaper || defaultSettings.adminWallpaper,
          playerCardBg: data.playerCardBg || defaultSettings.playerCardBg,
          matchCardBg: data.matchCardBg || defaultSettings.matchCardBg,
          teamStatsBg: data.teamStatsBg || '',
          themeMode: data.themeMode === 'dark' ? 'dark' : 'light',
          lightBgColor: data.lightBgColor || defaultSettings.lightBgColor,
          darkBgColor: data.darkBgColor || defaultSettings.darkBgColor,
          hasCustomPin: Boolean(data.hasCustomPin),
          isCommunityEnabled: data.isCommunityEnabled !== false,
          showHeroOverlay: Boolean(data.showHeroOverlay),
          heroTagline: data.heroTagline || defaultSettings.heroTagline,
          heroSubtitle: data.heroSubtitle || defaultSettings.heroSubtitle,
          heroCtaText: data.heroCtaText || defaultSettings.heroCtaText,
        });
      }
    } catch (err) {
      console.warn('Failed to fetch system settings:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();

    const handleUpdated = () => {
      fetchSettings();
    };

    window.addEventListener('system_settings_updated', handleUpdated);
    return () => {
      window.removeEventListener('system_settings_updated', handleUpdated);
    };
  }, [fetchSettings]);

  // Sync document theme attribute, custom bg CSS variables, title, and favicon dynamically in the browser
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', settings.themeMode === 'dark' ? 'dark' : 'light');
      document.documentElement.style.setProperty('--light-page-bg', settings.lightBgColor || '#f8fafc');
      document.documentElement.style.setProperty('--dark-page-bg', settings.darkBgColor || '#0a162e');
      const currentName = settings.teamName || 'Mars FC';
      document.title = `${currentName} - Website Komunitas Sepakbola`;

      if (settings.teamLogo) {
        let link: HTMLLinkElement | null = document.querySelector("link[rel*='icon']");
        if (!link) {
          link = document.createElement('link');
          link.rel = 'icon';
          document.head.appendChild(link);
        }
        link.href = '/api/team-logo?format=ico';
      }
    }
  }, [settings.teamName, settings.teamLogo, settings.themeMode, settings.lightBgColor, settings.darkBgColor]);

  return (
    <SystemSettingContext.Provider
      value={{
        ...settings,
        loading,
        refreshSettings: fetchSettings,
      }}
    >
      {children}
    </SystemSettingContext.Provider>
  );
}

export function useSystemSetting() {
  return useContext(SystemSettingContext);
}

