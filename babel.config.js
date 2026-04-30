module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      // Reanimated 4.x dùng worklets plugin, KHÔNG dùng reanimated/plugin
      'react-native-worklets/plugin',
    ],
  };
};
