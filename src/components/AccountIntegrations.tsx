import React, {useEffect, useState} from 'react';
import {View, Text} from 'react-native';
import {Choice} from './Choice';
import {ShareCode} from './ShareCode';
import {accountIntegrations} from '../api/stremio';

export function AccountIntegrations({
  account,
  enabled,
  change,
}: {
  account: string;
  enabled: boolean;
  change: (value: boolean) => Promise<void>;
}) {
  const [profile, setProfile] =
    useState<Awaited<ReturnType<typeof accountIntegrations>>>();
  const [show, setShow] = useState<'calendar' | 'connect'>();
  const [error, setError] = useState('');
  const [attempt, refresh] = useState(0);
  useEffect(() => {
    let live = true;
    setProfile(undefined);
    setError('');
    accountIntegrations(account)
      .then((p) => {
        if (live) setProfile(p);
      })
      .catch(() => {
        if (live) setError('Could not load account integrations.');
      });
    return () => {
      live = false;
    };
  }, [account, attempt]);
  return (
    <View>
      {profile && (
        <>
          <Choice
            label="Subscribe to release calendar"
            onPress={() =>
              setShow(show === 'calendar' ? undefined : 'calendar')
            }
          />
          {profile.linked ? (
            <Choice
              label={'Share playback with Trakt · ' + (enabled ? 'On' : 'Off')}
              onPress={() =>
                change(!enabled).catch(() =>
                  setError('Could not save Trakt preference.'),
                )
              }
            />
          ) : (
            <Choice
              label="Connect Trakt"
              onPress={() =>
                setShow(show === 'connect' ? undefined : 'connect')
              }
            />
          )}
          {show && (show !== 'connect' || !profile.linked) && (
            <>
              <Text style={{color: 'white'}}>
                {show === 'calendar'
                  ? 'Scan on your phone to subscribe to your private calendar feed.'
                  : 'Scan on your phone to link Trakt, then refresh here.'}
              </Text>
              <ShareCode url={profile[show]} />
            </>
          )}
        </>
      )}
      <Text style={{color: 'white'}}>
        {error || (!profile ? 'Loading account…' : '')}
      </Text>
      <Choice
        label="Refresh integration status"
        onPress={() => refresh((n) => n + 1)}
      />
    </View>
  );
}
