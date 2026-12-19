import React from 'react';
import {Image, ImageSourcePropType, StyleSheet, Text, View} from 'react-native';
import {languageLabel} from '../api/streamLanguages';
import {dp} from './tv';
// Pictures from flag-icons 7.9.0 (MIT, see assets/flags/LICENSE). The globe is
// drawn for this app. Pictures do not depend on the TV having an emoji font.
export const flagImages: Record<string, ImageSourcePropType> = {
  ae: require('../assets/flags/ae.png'),
  ar: require('../assets/flags/ar.png'),
  at: require('../assets/flags/at.png'),
  au: require('../assets/flags/au.png'),
  be: require('../assets/flags/be.png'),
  bg: require('../assets/flags/bg.png'),
  br: require('../assets/flags/br.png'),
  ca: require('../assets/flags/ca.png'),
  ch: require('../assets/flags/ch.png'),
  cl: require('../assets/flags/cl.png'),
  cn: require('../assets/flags/cn.png'),
  co: require('../assets/flags/co.png'),
  cz: require('../assets/flags/cz.png'),
  de: require('../assets/flags/de.png'),
  dk: require('../assets/flags/dk.png'),
  ee: require('../assets/flags/ee.png'),
  eg: require('../assets/flags/eg.png'),
  es: require('../assets/flags/es.png'),
  'es-ct': require('../assets/flags/es-ct.png'),
  fi: require('../assets/flags/fi.png'),
  fr: require('../assets/flags/fr.png'),
  gb: require('../assets/flags/gb.png'),
  gr: require('../assets/flags/gr.png'),
  hk: require('../assets/flags/hk.png'),
  hr: require('../assets/flags/hr.png'),
  hu: require('../assets/flags/hu.png'),
  id: require('../assets/flags/id.png'),
  ie: require('../assets/flags/ie.png'),
  il: require('../assets/flags/il.png'),
  in: require('../assets/flags/in.png'),
  ir: require('../assets/flags/ir.png'),
  is: require('../assets/flags/is.png'),
  it: require('../assets/flags/it.png'),
  jp: require('../assets/flags/jp.png'),
  kr: require('../assets/flags/kr.png'),
  lt: require('../assets/flags/lt.png'),
  lv: require('../assets/flags/lv.png'),
  multi: require('../assets/flags/multi.png'),
  mx: require('../assets/flags/mx.png'),
  my: require('../assets/flags/my.png'),
  nl: require('../assets/flags/nl.png'),
  no: require('../assets/flags/no.png'),
  ph: require('../assets/flags/ph.png'),
  pk: require('../assets/flags/pk.png'),
  pl: require('../assets/flags/pl.png'),
  pt: require('../assets/flags/pt.png'),
  ro: require('../assets/flags/ro.png'),
  rs: require('../assets/flags/rs.png'),
  ru: require('../assets/flags/ru.png'),
  sa: require('../assets/flags/sa.png'),
  se: require('../assets/flags/se.png'),
  si: require('../assets/flags/si.png'),
  sk: require('../assets/flags/sk.png'),
  th: require('../assets/flags/th.png'),
  tr: require('../assets/flags/tr.png'),
  tw: require('../assets/flags/tw.png'),
  ua: require('../assets/flags/ua.png'),
  us: require('../assets/flags/us.png'),
  vn: require('../assets/flags/vn.png'),
};
const LIMIT = 6;
export function LanguageFlags({languages}: {languages: string[]}) {
  if (!languages.length) return null;
  const extra = languages.length - LIMIT;
  return (
    <View
      accessibilityLabel={
        'Languages: ' + languages.map(languageLabel).join(', ')
      }
      style={styles.row}>
      {languages.slice(0, LIMIT).map((code) =>
        flagImages[code] ? (
          <Image
            key={code}
            testID={'flag-' + code}
            source={flagImages[code]}
            style={[styles.flag, code !== 'multi' && styles.edge]}
          />
        ) : (
          <Text key={code} style={styles.code}>
            {code.toUpperCase()}
          </Text>
        ),
      )}
      {extra > 0 && <Text style={styles.code}>{'+' + extra}</Text>}
    </View>
  );
}
const styles = StyleSheet.create({
  row: {flexDirection: 'row', alignItems: 'center', marginTop: dp(4)},
  flag: {width: dp(18), height: dp(13.5), marginRight: dp(5)},
  edge: {borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)'},
  code: {
    color: 'white',
    fontSize: dp(9),
    fontWeight: 'bold',
    marginRight: dp(5),
  },
});
