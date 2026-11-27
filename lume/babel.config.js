module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // WatermelonDB models: legacy decorators, then class properties. Explicit because release (Hermes) builds
    // otherwise skip the class-properties transform and every model fails with "Decorating class property failed".
    // Scoped to the models: applied globally it breaks React Native's private class methods.
    overrides: [{
      test: filename => !!filename && /src[\\/]db[\\/]models[\\/]/.test(filename),
      plugins: [
        ['@babel/plugin-proposal-decorators', { legacy: true }],
        ['@babel/plugin-transform-class-properties', { loose: true }],
      ],
    }],
    plugins: [
      'react-native-reanimated/plugin',
    ],
  };
};
