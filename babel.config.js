module.exports = {
  overrides: [
    {
      test: /node_modules[\\/]mp4box[\\/]/,
      plugins: ['@babel/plugin-transform-class-static-block'],
    },
  ],
  presets: ['module:@react-native/babel-preset'],
};
