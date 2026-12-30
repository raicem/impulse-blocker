const path = require('path');
const CleanWebpackPlugin = require('clean-webpack-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');

module.exports = (_env, argv = {}) => {
  const isProduction = argv.mode === 'production';

  return {
    entry: {
      background: './src/background.js',
      popup: './src/popup/index.js',
      options: './src/options/index.js',
    },
    output: {
      path: path.resolve(__dirname, 'extension/dist'),
      filename: '[name].bundle.js',
    },
    module: {
      rules: [
        {
          test: /\.m?js$/,
          exclude: /(node_modules)/,
          use: {
            loader: 'babel-loader',
          },
        },
        {
          test: /\.css$/,
          use: [MiniCssExtractPlugin.loader, 'css-loader'],
        },
        {
          test: /\.(png|svg|jpg|gif)$/,
          use: [
            {
              loader: 'file-loader',
              options: {
                publicPath: '../../dist',
              },
            },
          ],
        },
      ],
    },
    devtool: isProduction ? false : 'source-map',
    plugins: [
      new CleanWebpackPlugin([path.resolve(__dirname, 'extension/dist')]),
      new MiniCssExtractPlugin({
        filename: '[name].css',
      }),
    ],
  };
};
