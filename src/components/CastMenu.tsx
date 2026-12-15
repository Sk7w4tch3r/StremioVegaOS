import React, {useEffect, useRef, useState} from 'react';
import {Text, View} from 'react-native';
import {TorrentEngine} from '@amazon-devices/torrentengine';
import {MenuItem} from './PlayerControl';
import {dp} from './tv';

type Receiver = {id: string; name: string};

export function CastMenu({
  url,
  position,
  transferred,
}: {
  url: string;
  position: () => number;
  transferred: () => void;
}) {
  const [attempt, refresh] = useState(0);
  const [devices, setDevices] = useState<Receiver[]>([]);
  const [status, say] = useState('');
  const sending = useRef(false);
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    let current = true;
    setDevices([]);
    say('Looking for Google Cast receivers…');
    TorrentEngine.discoverReceivers()
      .then((raw) => {
        if (!current) return;
        const rows: Receiver[] = JSON.parse(raw);
        setDevices(rows);
        say(
          rows.length
            ? 'Choose a receiver to play this stream.'
            : 'No Google Cast receivers found on this network.',
        );
      })
      .catch(() => {
        if (current) say('Receiver discovery failed.');
      });
    return () => {
      current = false;
    };
  }, [attempt]);
  async function send(device: Receiver) {
    if (sending.current) return;
    sending.current = true;
    say('Connecting to ' + device.name + '…');
    try {
      const result = await TorrentEngine.castVideo(
        device.id,
        url,
        Math.max(0, Math.floor(position())),
      );
      if (live.current) {
        transferred();
        say(result);
      }
    } catch {
      if (live.current) say('The receiver could not start this stream.');
    } finally {
      sending.current = false;
    }
  }
  return (
    <View>
      <Text style={{color: 'white', fontSize: dp(14)}}>{status}</Text>
      {devices.map((device) => (
        <MenuItem
          key={device.id}
          label={device.name}
          onPress={() => void send(device)}
        />
      ))}
      <MenuItem
        label="Find receivers again"
        onPress={() => {
          if (!sending.current) refresh((n) => n + 1);
        }}
      />
    </View>
  );
}
