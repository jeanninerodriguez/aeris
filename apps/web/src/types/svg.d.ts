// Los SVG oficiales de marca viven en packages/tokens/assets. Next los importa como imagen
// estática ({ src, height, width }). Se declara aquí para que el typecheck no dependa de
// next-env.d.ts ni de .next, que están en .gitignore y no existen en el CI.
declare module "@aeris/tokens/assets/*.svg" {
  const content: { src: string; height: number; width: number };
  export default content;
}
