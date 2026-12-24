/** Other names for some of the levels, when this machine has them. See src/local/README.md. */
const here=(require as unknown as {context(dir:string,deep:boolean,match:RegExp):{(file:string):Record<string,string>;keys():string[]}}).context('./local',false,/^\.\/level-names\.json$/);
export const levelNames:Record<string,string>=here.keys().length?here(here.keys()[0]!):{};
