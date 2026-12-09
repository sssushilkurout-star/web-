import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
export const supabase=createClient('https://mfdiicegsgbcbvyeuxgi.supabase.co','sb_publishable_I_ypFDUGPQdtct0U5FMhAQ_02rIepBx',{auth:{storage:AsyncStorage,autoRefreshToken:true,persistSession:true,detectSessionInUrl:false}});
export async function riderRpc<T=any>(name:string,args:Record<string,unknown>={}){const {data,error}=await supabase.rpc(name,args);if(error)throw error;return data as T;}
