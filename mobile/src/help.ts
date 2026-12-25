import {Alert,Linking} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import {brand} from './branding';
/** Opens an email to us. A phone with no mail app still gets the address. */
export async function getHelp(){
 const address=brand.support.replace('mailto:','');
 try{await Linking.openURL(brand.support);}
 catch{Alert.alert('email us',`${address}\nwe read every one.`,[{text:'copy the address',onPress:()=>void Clipboard.setStringAsync(address)},{text:'close',style:'cancel'}]);}
}
/** Opens a page of ours in the browser, and says so when it can't. */
export async function openLink(url:string){
 try{await Linking.openURL(url);}catch{Alert.alert('that didn’t open',`you can find it at ${url.replace('https://','')}`,[{text:'copy the link',onPress:()=>void Clipboard.setStringAsync(url)},{text:'close',style:'cancel'}]);}
}
