declare module "*.css";
declare module '*?worker' {
  const Travailleur: new () => Worker;
  export default Travailleur;
}
